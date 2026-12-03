from __future__ import annotations

import hmac
import json
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any


DatabaseTarget = Path | str


def _is_postgres(target: DatabaseTarget) -> bool:
    return isinstance(target, str) and target.startswith(("postgresql://", "postgres://"))


def _postgres_sql(statement: str) -> str:
    return statement.replace(" COLLATE NOCASE", "").replace("?", "%s")


class _ConnectionAdapter:
    def __init__(self, connection: Any, *, postgres: bool) -> None:
        self._connection = connection
        self.postgres = postgres

    def execute(self, statement: str, parameters: tuple[Any, ...] = ()) -> Any:
        sql = _postgres_sql(statement) if self.postgres else statement
        return self._connection.execute(sql, parameters)

    def executescript(self, script: str) -> None:
        if not self.postgres:
            self._connection.executescript(script)
            return
        for statement in script.split(";"):
            if statement.strip():
                self._connection.execute(_postgres_sql(statement))

    def commit(self) -> None:
        self._connection.commit()

    def rollback(self) -> None:
        self._connection.rollback()

    def close(self) -> None:
        self._connection.close()


def _connect(target: DatabaseTarget, *, timeout: int = 5) -> _ConnectionAdapter:
    if _is_postgres(target):
        try:
            import psycopg
            from psycopg.rows import dict_row
        except ImportError as error:
            raise RuntimeError(
                "PostgreSQL requires the psycopg dependency. Reinstall the server package."
            ) from error
        connection = psycopg.connect(
            target,
            connect_timeout=timeout,
            row_factory=dict_row,
            prepare_threshold=None,
        )
        return _ConnectionAdapter(connection, postgres=True)

    connection = sqlite3.connect(Path(target), timeout=timeout)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return _ConnectionAdapter(connection, postgres=False)


def _is_integrity_error(error: Exception) -> bool:
    if isinstance(error, sqlite3.IntegrityError):
        return True
    try:
        import psycopg
    except ImportError:
        return False
    return isinstance(error, psycopg.IntegrityError)


SCHEMA = """
CREATE TABLE IF NOT EXISTS app_metadata (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'viewer')),
    is_active INTEGER NOT NULL DEFAULT 1,
    email TEXT,
    email_verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_token
ON user_sessions(token_hash);

CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id INTEGER PRIMARY KEY,
    browser_notifications_enabled INTEGER NOT NULL DEFAULT 0,
    notify_critical INTEGER NOT NULL DEFAULT 1,
    notify_warning INTEGER NOT NULL DEFAULT 0,
    email_alerts_enabled INTEGER NOT NULL DEFAULT 0,
    weekly_summary_enabled INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id INTEGER,
    actor_username TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    details TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created
ON audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS agent_enrollment_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    created_by_user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS health_check_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    score INTEGER NOT NULL CHECK (score >= 0 AND score <= 100),
    latency_ms REAL NOT NULL CHECK (latency_ms >= 0),
    responsiveness_score INTEGER NOT NULL CHECK (responsiveness_score >= 0 AND responsiveness_score <= 100),
    compute_score INTEGER NOT NULL CHECK (compute_score >= 0 AND compute_score <= 100),
    browser TEXT NOT NULL,
    logical_processors INTEGER NOT NULL CHECK (logical_processors >= 0),
    device_memory_gb REAL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS account_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_account_tokens_user_purpose
ON account_tokens(user_id, purpose, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_health_check_runs_user_created
ON health_check_runs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS machines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    hostname TEXT NOT NULL,
    display_name TEXT,
    identifier TEXT,
    agent_key_hash TEXT,
    owner_user_id INTEGER,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS metric_samples (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    machine_id INTEGER NOT NULL,
    captured_at TEXT NOT NULL,
    received_at TEXT NOT NULL,
    cpu_percent REAL NOT NULL CHECK (cpu_percent >= 0 AND cpu_percent <= 100),
    ram_used_bytes INTEGER NOT NULL CHECK (ram_used_bytes >= 0),
    ram_total_bytes INTEGER NOT NULL CHECK (ram_total_bytes > 0),
    ram_percent REAL NOT NULL CHECK (ram_percent >= 0 AND ram_percent <= 100),
    disk_used_bytes INTEGER,
    disk_total_bytes INTEGER,
    disk_percent REAL,
    disk_read_bytes INTEGER,
    disk_write_bytes INTEGER,
    disk_read_bytes_per_second REAL,
    disk_write_bytes_per_second REAL,
    network_rx_bytes INTEGER,
    network_tx_bytes INTEGER,
    network_rx_bytes_per_second REAL,
    network_tx_bytes_per_second REAL,
    uptime_seconds INTEGER,
    os_name TEXT,
    os_version TEXT,
    agent_version TEXT,
    processes_json TEXT,
    drives_json TEXT,
    reliability_monitoring_enabled INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_metric_samples_machine_captured
ON metric_samples(machine_id, captured_at DESC);

CREATE TABLE IF NOT EXISTS reliability_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    machine_id INTEGER NOT NULL,
    provider TEXT NOT NULL,
    event_id INTEGER NOT NULL,
    record_id INTEGER NOT NULL,
    level INTEGER NOT NULL,
    channel TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    received_at TEXT NOT NULL,
    FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE,
    UNIQUE (machine_id, channel, record_id)
);

CREATE INDEX IF NOT EXISTS idx_reliability_events_machine_occurred
ON reliability_events(machine_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS alert_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    metric TEXT NOT NULL,
    threshold REAL NOT NULL,
    minimum_duration_seconds INTEGER NOT NULL,
    severity TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    machine_id INTEGER NOT NULL,
    alert_rule_id INTEGER NOT NULL,
    status TEXT NOT NULL,
    opened_at TEXT NOT NULL,
    acknowledged_at TEXT,
    resolved_at TEXT,
    peak_value REAL NOT NULL,
    FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE CASCADE,
    FOREIGN KEY (alert_rule_id) REFERENCES alert_rules(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_open_alert_per_rule_machine
ON alerts(machine_id, alert_rule_id)
WHERE status IN ('active', 'acknowledged');

-- One row per alert that has been emailed, so each alert is sent at most once.
CREATE TABLE IF NOT EXISTS alert_emails (
    alert_id BIGINT PRIMARY KEY,
    recipient TEXT NOT NULL,
    sent_at TEXT NOT NULL,
    FOREIGN KEY (alert_id) REFERENCES alerts(id) ON DELETE CASCADE
);

-- When each user last received the weekly health summary email.
CREATE TABLE IF NOT EXISTS summary_emails (
    user_id INTEGER PRIMARY KEY,
    last_sent_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
"""

POSTGRES_SCHEMA = SCHEMA.replace(
    "INTEGER PRIMARY KEY AUTOINCREMENT",
    "BIGSERIAL PRIMARY KEY",
).replace(" COLLATE NOCASE", "").replace(
    "user_id INTEGER",
    "user_id BIGINT",
).replace(
    "created_by_user_id INTEGER",
    "created_by_user_id BIGINT",
).replace(
    "machine_id INTEGER",
    "machine_id BIGINT",
).replace(
    "owner_user_id INTEGER",
    "owner_user_id BIGINT",
).replace(
    "alert_rule_id INTEGER",
    "alert_rule_id BIGINT",
)


def initialize_database(database_path: DatabaseTarget) -> None:
    postgres = _is_postgres(database_path)
    if not postgres:
        Path(database_path).parent.mkdir(parents=True, exist_ok=True)

    with closing(_connect(database_path)) as connection:
        if not postgres:
            connection.execute("PRAGMA journal_mode=WAL;")
            connection.execute("PRAGMA foreign_keys=OFF;")
        connection.executescript(POSTGRES_SCHEMA if postgres else SCHEMA)
        if postgres:
            connection.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT")
            connection.execute(
                "ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified INTEGER NOT NULL DEFAULT 0"
            )
            connection.execute(
                "ALTER TABLE metric_samples ADD COLUMN IF NOT EXISTS processes_json TEXT"
            )
            for column in ("email_alerts_enabled", "weekly_summary_enabled"):
                connection.execute(
                    "ALTER TABLE notification_preferences "
                    f"ADD COLUMN IF NOT EXISTS {column} INTEGER NOT NULL DEFAULT 0"
                )
            for column_definition in (
                "disk_read_bytes BIGINT",
                "disk_write_bytes BIGINT",
                "disk_read_bytes_per_second REAL",
                "disk_write_bytes_per_second REAL",
                "network_rx_bytes_per_second REAL",
                "network_tx_bytes_per_second REAL",
                "drives_json TEXT",
                "reliability_monitoring_enabled INTEGER NOT NULL DEFAULT 0",
            ):
                connection.execute(
                    f"ALTER TABLE metric_samples ADD COLUMN IF NOT EXISTS {column_definition}"
                )
        else:
            _migrate_users_table(connection)
            _migrate_machines_table(connection)
            _migrate_metric_samples_table(connection)
            _migrate_notification_preferences_table(connection)
        connection.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL"
        )
        connection.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_machines_identifier ON machines(identifier)"
        )
        connection.execute(
            "CREATE INDEX IF NOT EXISTS idx_machines_owner ON machines(owner_user_id)"
        )
        connection.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_machines_owner_hostname
            ON machines(owner_user_id, hostname)
            """
        )
        default_alert_rules = (
            (1, "Sustained high CPU", "cpu_percent", 90, 120, "critical", 1),
            (2, "Sustained high memory", "ram_percent", 90, 120, "critical", 1),
            (3, "System drive space low", "disk_percent", 90, 300, "warning", 1),
            (4, "Monitor offline", "agent_offline_seconds", 90, 0, "critical", 1),
            (5, "Sustained high disk activity", "disk_activity_mib_per_second", 50, 120, "warning", 0),
            (6, "Sustained high network activity", "network_activity_mib_per_second", 50, 120, "warning", 0),
        )
        for rule in default_alert_rules:
            connection.execute(
                """
                INSERT INTO alert_rules (
                    id, name, metric, threshold, minimum_duration_seconds, severity, enabled
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO NOTHING
                """,
                rule,
            )
        connection.execute(
            """
            INSERT INTO app_metadata (key, value)
            VALUES ('schema_version', 'sprint-26')
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """
        )
        connection.commit()


def prune_old_metric_samples(database_path: DatabaseTarget, retention_days: int = 7) -> int:
    cutoff = (datetime.now(timezone.utc) - timedelta(days=retention_days)).isoformat()
    with closing(_connect(database_path)) as connection:
        cursor = connection.execute(
            "DELETE FROM metric_samples WHERE captured_at < ?",
            (cutoff,),
        )
        connection.execute(
            "DELETE FROM reliability_events WHERE occurred_at < ?",
            (cutoff,),
        )
        connection.commit()
        return cursor.rowcount


def get_retention_overview(database_path: DatabaseTarget, retention_days: int = 7) -> dict[str, int]:
    cutoff = (datetime.now(timezone.utc) - timedelta(days=retention_days)).isoformat()
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM metric_samples) AS metric_samples,
                (SELECT COUNT(*) FROM reliability_events) AS reliability_events,
                (SELECT COUNT(*) FROM metric_samples WHERE captured_at < ?) AS expired_metric_samples,
                (SELECT COUNT(*) FROM reliability_events WHERE occurred_at < ?) AS expired_reliability_events
            """,
            (cutoff, cutoff),
        ).fetchone()
        return {key: int(row[key]) for key in row.keys()}


def count_users(database_path: DatabaseTarget) -> int:
    with closing(_connect(database_path)) as connection:
        row = connection.execute("SELECT COUNT(*) AS count FROM users").fetchone()
        return int(row["count"])


def create_user(
    database_path: DatabaseTarget,
    *,
    username: str,
    display_name: str,
    password_hash: str,
    role: str,
    email: str | None = None,
    email_verified: bool = False,
) -> dict[str, Any] | None:
    created_at = datetime.now(timezone.utc).isoformat()
    try:
        with closing(_connect(database_path)) as connection:
            row = connection.execute(
                """
                INSERT INTO users (
                    username, display_name, password_hash, role,
                    email, email_verified, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                RETURNING id
                """,
                (
                    username,
                    display_name,
                    password_hash,
                    role,
                    email,
                    int(email_verified),
                    created_at,
                ),
            ).fetchone()
            user_id = row["id"]
            connection.commit()
            row = connection.execute(
                """
                SELECT id, username, display_name, role, is_active,
                       email, email_verified, created_at
                FROM users WHERE id = ?
                """,
                (user_id,),
            ).fetchone()
            return {**dict(row), "is_active": bool(row["is_active"])}
    except Exception as error:
        if _is_integrity_error(error):
            return None
        raise


def get_user_for_login(database_path: DatabaseTarget, username: str) -> dict[str, Any] | None:
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            "SELECT * FROM users WHERE username = ? AND is_active = 1",
            (username,),
        ).fetchone()
        return dict(row) if row is not None else None


def list_users(database_path: DatabaseTarget) -> list[dict[str, Any]]:
    with closing(_connect(database_path)) as connection:
        rows = connection.execute(
            """
            SELECT users.id, users.username, users.display_name, users.role,
                   users.is_active, users.email, users.email_verified,
                   users.created_at, COUNT(machines.id) AS device_count
            FROM users
            LEFT JOIN machines ON machines.owner_user_id = users.id
            GROUP BY users.id, users.username, users.display_name, users.role,
                      users.is_active, users.email, users.email_verified, users.created_at
            ORDER BY users.username COLLATE NOCASE
            """
        ).fetchall()
        return [{**dict(row), "is_active": bool(row["is_active"])} for row in rows]


def count_active_admins(database_path: DatabaseTarget) -> int:
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1"
        ).fetchone()
        return int(row["count"])


def get_platform_overview(database_path: DatabaseTarget) -> dict[str, int]:
    online_cutoff = (datetime.now(timezone.utc) - timedelta(seconds=90)).isoformat()
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM users) AS total_users,
                (SELECT COUNT(*) FROM users WHERE is_active = 1) AS active_users,
                (SELECT COUNT(*) FROM machines) AS total_devices,
                (SELECT COUNT(*) FROM machines WHERE last_seen_at >= ?) AS online_devices,
                (SELECT COUNT(*) FROM metric_samples) AS metric_samples,
                (SELECT COUNT(*) FROM health_check_runs) AS health_checks
            """,
            (online_cutoff,),
        ).fetchone()
        return {key: int(value) for key, value in dict(row).items()}


def create_audit_log(
    database_path: DatabaseTarget,
    *,
    actor_user_id: int | None,
    actor_username: str,
    action: str,
    target_type: str,
    target_id: str | None = None,
    details: str | None = None,
) -> None:
    with closing(_connect(database_path)) as connection:
        connection.execute(
            """
            INSERT INTO audit_logs (
                actor_user_id, actor_username, action, target_type,
                target_id, details, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                actor_user_id,
                actor_username,
                action,
                target_type,
                target_id,
                details,
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        connection.commit()


def list_audit_logs(database_path: DatabaseTarget, limit: int = 100) -> list[dict[str, Any]]:
    with closing(_connect(database_path)) as connection:
        rows = connection.execute(
            """
            SELECT id, actor_user_id, actor_username, action, target_type,
                   target_id, details, created_at
            FROM audit_logs
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        return [dict(row) for row in rows]


def set_user_active(
    database_path: DatabaseTarget,
    user_id: int,
    is_active: bool,
) -> dict[str, Any] | None:
    with closing(_connect(database_path)) as connection:
        cursor = connection.execute(
            "UPDATE users SET is_active = ? WHERE id = ?",
            (int(is_active), user_id),
        )
        if not is_active:
            connection.execute("DELETE FROM user_sessions WHERE user_id = ?", (user_id,))
        connection.commit()
        if cursor.rowcount == 0:
            return None
        row = connection.execute(
            """
            SELECT id, username, display_name, role, is_active,
                   email, email_verified, created_at
            FROM users WHERE id = ?
            """,
            (user_id,),
        ).fetchone()
        return {**dict(row), "is_active": bool(row["is_active"])}


def reset_admin_password(
    database_path: DatabaseTarget,
    username: str,
    password_hash: str,
) -> bool:
    """Replace one Administrator password and invalidate all of its sessions."""
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            "SELECT id FROM users WHERE username = ? AND role = 'admin'",
            (username,),
        ).fetchone()
        if row is None:
            return False
        connection.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (password_hash, row["id"]),
        )
        connection.execute("DELETE FROM user_sessions WHERE user_id = ?", (row["id"],))
        connection.commit()
        return True


def update_user_profile(
    database_path: DatabaseTarget,
    user_id: int,
    display_name: str,
) -> dict[str, Any] | None:
    with closing(_connect(database_path)) as connection:
        cursor = connection.execute(
            "UPDATE users SET display_name = ? WHERE id = ?",
            (display_name, user_id),
        )
        connection.commit()
        if cursor.rowcount == 0:
            return None
        row = connection.execute(
            """
            SELECT id, username, display_name, role, is_active,
                   email, email_verified, created_at
            FROM users WHERE id = ?
            """,
            (user_id,),
        ).fetchone()
        return {**dict(row), "is_active": bool(row["is_active"])}


def get_notification_preferences(
    database_path: DatabaseTarget,
    user_id: int,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        connection.execute(
            """
            INSERT INTO notification_preferences (
                user_id, browser_notifications_enabled,
                notify_critical, notify_warning, updated_at
            ) VALUES (?, 0, 1, 0, ?)
            ON CONFLICT(user_id) DO NOTHING
            """,
            (user_id, now),
        )
        connection.commit()
        row = connection.execute(
            "SELECT * FROM notification_preferences WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        if row is None:
            raise RuntimeError("Notification preferences could not be created")
        return {
            "browser_notifications_enabled": bool(row["browser_notifications_enabled"]),
            "notify_critical": bool(row["notify_critical"]),
            "notify_warning": bool(row["notify_warning"]),
            "email_alerts_enabled": bool(row["email_alerts_enabled"]),
            "weekly_summary_enabled": bool(row["weekly_summary_enabled"]),
            "updated_at": row["updated_at"],
        }


def update_notification_preferences(
    database_path: DatabaseTarget,
    user_id: int,
    values: dict[str, bool],
) -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        connection.execute(
            """
            INSERT INTO notification_preferences (
                user_id, browser_notifications_enabled,
                notify_critical, notify_warning, email_alerts_enabled,
                weekly_summary_enabled, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                browser_notifications_enabled = excluded.browser_notifications_enabled,
                notify_critical = excluded.notify_critical,
                notify_warning = excluded.notify_warning,
                email_alerts_enabled = excluded.email_alerts_enabled,
                weekly_summary_enabled = excluded.weekly_summary_enabled,
                updated_at = excluded.updated_at
            """,
            (
                user_id,
                int(values["browser_notifications_enabled"]),
                int(values["notify_critical"]),
                int(values["notify_warning"]),
                int(values.get("email_alerts_enabled", False)),
                int(values.get("weekly_summary_enabled", False)),
                now,
            ),
        )
        connection.commit()
    return get_notification_preferences(database_path, user_id)


def change_user_password(
    database_path: DatabaseTarget,
    user_id: int,
    password_hash: str,
) -> bool:
    with closing(_connect(database_path)) as connection:
        cursor = connection.execute(
            "UPDATE users SET password_hash = ? WHERE id = ? AND is_active = 1",
            (password_hash, user_id),
        )
        if cursor.rowcount == 0:
            connection.rollback()
            return False
        connection.execute("DELETE FROM user_sessions WHERE user_id = ?", (user_id,))
        connection.commit()
        return True


def get_user_by_email(database_path: DatabaseTarget, email: str) -> dict[str, Any] | None:
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            "SELECT * FROM users WHERE email = ? AND is_active = 1",
            (email,),
        ).fetchone()
        return dict(row) if row is not None else None


def update_user_email(
    database_path: DatabaseTarget,
    user_id: int,
    email: str,
) -> dict[str, Any] | None:
    try:
        with closing(_connect(database_path)) as connection:
            cursor = connection.execute(
                "UPDATE users SET email = ?, email_verified = 0 WHERE id = ? AND is_active = 1",
                (email, user_id),
            )
            if cursor.rowcount == 0:
                connection.rollback()
                return None
            connection.execute(
                "DELETE FROM account_tokens WHERE user_id = ?",
                (user_id,),
            )
            connection.commit()
            row = connection.execute(
                """
                SELECT id, username, display_name, role, is_active,
                       email, email_verified, created_at
                FROM users WHERE id = ?
                """,
                (user_id,),
            ).fetchone()
            return {**dict(row), "is_active": bool(row["is_active"])}
    except Exception as error:
        if _is_integrity_error(error):
            return None
        raise


def create_account_token(
    database_path: DatabaseTarget,
    *,
    user_id: int,
    purpose: str,
    token_hash: str,
    expires_at: str,
) -> None:
    created_at = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        connection.execute(
            "DELETE FROM account_tokens WHERE user_id = ? AND purpose = ?",
            (user_id, purpose),
        )
        connection.execute(
            """
            INSERT INTO account_tokens (
                user_id, purpose, token_hash, expires_at, created_at
            ) VALUES (?, ?, ?, ?, ?)
            """,
            (user_id, purpose, token_hash, expires_at, created_at),
        )
        connection.commit()


def verify_email_with_token(database_path: DatabaseTarget, token_hash: str) -> bool:
    now = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            """
            UPDATE account_tokens SET used_at = ?
            WHERE token_hash = ? AND purpose = 'verify_email'
              AND used_at IS NULL AND expires_at > ?
            RETURNING user_id
            """,
            (now, token_hash, now),
        ).fetchone()
        if row is None:
            connection.rollback()
            return False
        connection.execute(
            "UPDATE users SET email_verified = 1 WHERE id = ?",
            (row["user_id"],),
        )
        connection.commit()
        return True


def reset_password_with_token(
    database_path: DatabaseTarget,
    token_hash: str,
    password_hash: str,
) -> bool:
    now = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            """
            UPDATE account_tokens SET used_at = ?
            WHERE token_hash = ? AND purpose = 'reset_password'
              AND used_at IS NULL AND expires_at > ?
            RETURNING user_id
            """,
            (now, token_hash, now),
        ).fetchone()
        if row is None:
            connection.rollback()
            return False
        connection.execute(
            "UPDATE users SET password_hash = ? WHERE id = ? AND is_active = 1",
            (password_hash, row["user_id"]),
        )
        connection.execute(
            "DELETE FROM user_sessions WHERE user_id = ?",
            (row["user_id"],),
        )
        connection.commit()
        return True


def delete_user_account(
    database_path: DatabaseTarget,
    user_id: int,
    username: str,
) -> bool:
    """Delete one regular User and all owner-scoped data while retaining an audit record."""
    with closing(_connect(database_path)) as connection:
        account = connection.execute(
            "SELECT id, role FROM users WHERE id = ? AND is_active = 1",
            (user_id,),
        ).fetchone()
        if account is None or account["role"] != "viewer":
            connection.rollback()
            return False
        connection.execute(
            """
            INSERT INTO audit_logs (
                actor_user_id, actor_username, action, target_type,
                target_id, details, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                username,
                "account.deleted",
                "user",
                str(user_id),
                "User permanently deleted their account and owned monitoring data",
                datetime.now(timezone.utc).isoformat(),
            ),
        )
        cursor = connection.execute(
            "DELETE FROM users WHERE id = ? AND role = 'viewer'",
            (user_id,),
        )
        connection.commit()
        return cursor.rowcount == 1


# Each account keeps its latest 30 browser health checks, enough to show a trend.
HEALTH_CHECK_HISTORY_LIMIT = 30


def create_health_check_run(
    database_path: DatabaseTarget,
    user_id: int,
    values: dict[str, Any],
) -> dict[str, Any]:
    created_at = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            """
            INSERT INTO health_check_runs (
                user_id, score, latency_ms, responsiveness_score, compute_score,
                browser, logical_processors, device_memory_gb, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            RETURNING id
            """,
            (
                user_id,
                values["score"],
                values["latency_ms"],
                values["responsiveness_score"],
                values["compute_score"],
                values["browser"],
                values["logical_processors"],
                values["device_memory_gb"],
                created_at,
            ),
        ).fetchone()
        run_id = row["id"]
        connection.execute(
            """
            DELETE FROM health_check_runs
            WHERE user_id = ?
              AND id NOT IN (
                  SELECT id
                  FROM health_check_runs
                  WHERE user_id = ?
                  ORDER BY id DESC
                  LIMIT ?
              )
            """,
            (user_id, user_id, HEALTH_CHECK_HISTORY_LIMIT),
        )
        connection.commit()
        saved = connection.execute(
            """
            SELECT id, score, latency_ms, responsiveness_score, compute_score,
                   browser, logical_processors, device_memory_gb, created_at
            FROM health_check_runs WHERE id = ? AND user_id = ?
            """,
            (run_id, user_id),
        ).fetchone()
        return dict(saved)


def list_health_check_runs(
    database_path: DatabaseTarget,
    user_id: int,
    limit: int = HEALTH_CHECK_HISTORY_LIMIT,
) -> list[dict[str, Any]]:
    with closing(_connect(database_path)) as connection:
        rows = connection.execute(
            """
            SELECT id, score, latency_ms, responsiveness_score, compute_score,
                   browser, logical_processors, device_memory_gb, created_at
            FROM health_check_runs
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (user_id, limit),
        ).fetchall()
        return [dict(row) for row in rows]


def create_user_session(
    database_path: DatabaseTarget,
    *,
    user_id: int,
    token_hash: str,
    expires_at: str,
) -> None:
    created_at = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        connection.execute(
            """
            INSERT INTO user_sessions (user_id, token_hash, expires_at, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (user_id, token_hash, expires_at, created_at),
        )
        connection.commit()


def get_user_by_session(database_path: DatabaseTarget, token_hash: str) -> dict[str, Any] | None:
    now = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        connection.execute("DELETE FROM user_sessions WHERE expires_at <= ?", (now,))
        row = connection.execute(
            """
            SELECT users.id, users.username, users.display_name, users.role,
                   users.is_active, users.email, users.email_verified,
                   users.created_at
            FROM user_sessions
            JOIN users ON users.id = user_sessions.user_id
            WHERE user_sessions.token_hash = ? AND user_sessions.expires_at > ?
              AND users.is_active = 1
            """,
            (token_hash, now),
        ).fetchone()
        connection.commit()
        return {**dict(row), "is_active": True} if row is not None else None


def delete_user_session(database_path: DatabaseTarget, token_hash: str) -> None:
    with closing(_connect(database_path)) as connection:
        connection.execute("DELETE FROM user_sessions WHERE token_hash = ?", (token_hash,))
        connection.commit()


def prune_expired_security_records(database_path: DatabaseTarget) -> None:
    now = datetime.now(timezone.utc).isoformat()
    enrollment_history_cutoff = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    with closing(_connect(database_path)) as connection:
        connection.execute("DELETE FROM user_sessions WHERE expires_at <= ?", (now,))
        connection.execute(
            "DELETE FROM account_tokens WHERE expires_at <= ? OR used_at IS NOT NULL",
            (now,),
        )
        connection.execute(
            """
            DELETE FROM agent_enrollment_tokens
            WHERE expires_at <= ? OR (used_at IS NOT NULL AND used_at <= ?)
            """,
            (enrollment_history_cutoff, enrollment_history_cutoff),
        )
        connection.commit()


def create_agent_enrollment_token(
    database_path: DatabaseTarget,
    *,
    token_hash: str,
    created_by_user_id: int,
    expires_at: str,
) -> int:
    created_at = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            """
            INSERT INTO agent_enrollment_tokens (
                token_hash, created_by_user_id, expires_at, created_at
            ) VALUES (?, ?, ?, ?)
            RETURNING id
            """,
            (token_hash, created_by_user_id, expires_at, created_at),
        ).fetchone()
        connection.commit()
        return int(row["id"])


def get_agent_enrollment_status(
    database_path: DatabaseTarget,
    request_id: int,
    user_id: int,
) -> dict[str, Any] | None:
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            """
            SELECT id, expires_at, used_at
            FROM agent_enrollment_tokens
            WHERE id = ? AND created_by_user_id = ?
            """,
            (request_id, user_id),
        ).fetchone()
        return dict(row) if row is not None else None


def consume_agent_enrollment_token(database_path: DatabaseTarget, token_hash: str) -> int | None:
    now = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            """
            UPDATE agent_enrollment_tokens SET used_at = ?
            WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
            RETURNING created_by_user_id
            """,
            (now, token_hash, now),
        ).fetchone()
        connection.commit()
        return int(row["created_by_user_id"]) if row is not None else None


def revoke_agent_key(
    database_path: DatabaseTarget,
    machine_identifier: str,
    owner_user_id: int | None = None,
) -> bool:
    with closing(_connect(database_path)) as connection:
        cursor = connection.execute(
            """
            UPDATE machines SET agent_key_hash = NULL
            WHERE identifier = ? AND (CAST(? AS BIGINT) IS NULL OR owner_user_id = ?)
            """,
            (machine_identifier, owner_user_id, owner_user_id),
        )
        connection.commit()
        return cursor.rowcount == 1


def update_machine_display_name(
    database_path: DatabaseTarget,
    machine_identifier: str,
    display_name: str,
    owner_user_id: int | None = None,
) -> dict[str, Any] | None:
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            """
            UPDATE machines SET display_name = ?
            WHERE identifier = ?
              AND (CAST(? AS BIGINT) IS NULL OR owner_user_id = ?)
            RETURNING identifier, hostname, display_name
            """,
            (display_name, machine_identifier, owner_user_id, owner_user_id),
        ).fetchone()
        connection.commit()
        return dict(row) if row is not None else None


def delete_machine(
    database_path: DatabaseTarget,
    machine_identifier: str,
    owner_user_id: int | None = None,
) -> dict[str, Any] | None:
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            """
            SELECT id, identifier, hostname, display_name FROM machines
            WHERE identifier = ?
              AND (CAST(? AS BIGINT) IS NULL OR owner_user_id = ?)
            """,
            (machine_identifier, owner_user_id, owner_user_id),
        ).fetchone()
        if row is None:
            return None
        connection.execute(
            "DELETE FROM machines WHERE id = ?",
            (row["id"],),
        )
        connection.commit()
        return dict(row)


def clear_machine_telemetry(
    database_path: DatabaseTarget,
    machine_identifier: str,
    owner_user_id: int | None = None,
) -> dict[str, Any] | None:
    with closing(_connect(database_path)) as connection:
        machine = connection.execute(
            """
            SELECT id, hostname, display_name FROM machines
            WHERE identifier = ?
              AND (CAST(? AS BIGINT) IS NULL OR owner_user_id = ?)
            """,
            (machine_identifier, owner_user_id, owner_user_id),
        ).fetchone()
        if machine is None:
            return None
        machine_id = machine["id"]
        counts = connection.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM metric_samples WHERE machine_id = ?) AS metric_samples,
                (SELECT COUNT(*) FROM reliability_events WHERE machine_id = ?) AS reliability_events,
                (SELECT COUNT(*) FROM alerts WHERE machine_id = ?) AS alerts
            """,
            (machine_id, machine_id, machine_id),
        ).fetchone()
        connection.execute("DELETE FROM alerts WHERE machine_id = ?", (machine_id,))
        connection.execute("DELETE FROM reliability_events WHERE machine_id = ?", (machine_id,))
        connection.execute("DELETE FROM metric_samples WHERE machine_id = ?", (machine_id,))
        connection.commit()
        return {
            "hostname": machine["hostname"],
            "display_name": machine["display_name"],
            "metric_samples": int(counts["metric_samples"]),
            "reliability_events": int(counts["reliability_events"]),
            "alerts": int(counts["alerts"]),
        }


def _migrate_notification_preferences_table(connection: sqlite3.Connection) -> None:
    columns = {row[1] for row in connection.execute("PRAGMA table_info(notification_preferences)")}
    for column in ("email_alerts_enabled", "weekly_summary_enabled"):
        if column not in columns:
            connection.execute(
                "ALTER TABLE notification_preferences "
                f"ADD COLUMN {column} INTEGER NOT NULL DEFAULT 0"
            )


def _migrate_users_table(connection: sqlite3.Connection) -> None:
    columns = {row[1] for row in connection.execute("PRAGMA table_info(users)")}
    if "email" not in columns:
        connection.execute("ALTER TABLE users ADD COLUMN email TEXT")
    if "email_verified" not in columns:
        connection.execute(
            "ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0"
        )


def _migrate_machines_table(connection: sqlite3.Connection) -> None:
    columns = {
        row[1]
        for row in connection.execute("PRAGMA table_info(machines)").fetchall()
    }
    additions = {
        "display_name": "TEXT",
        "identifier": "TEXT",
        "agent_key_hash": "TEXT",
        "owner_user_id": "INTEGER",
    }
    for name, column_type in additions.items():
        if name not in columns:
            connection.execute(f"ALTER TABLE machines ADD COLUMN {name} {column_type}")
    connection.execute(
        """
        UPDATE machines
        SET owner_user_id = (SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1)
        WHERE owner_user_id IS NULL
        """
    )
    schema_row = connection.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'machines'"
    ).fetchone()
    schema_sql = str(schema_row["sql"] if schema_row is not None else "").upper()
    if "HOSTNAME TEXT NOT NULL UNIQUE" in schema_sql:
        connection.executescript(
            """
            CREATE TABLE machines_sprint11 (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                hostname TEXT NOT NULL,
                display_name TEXT,
                identifier TEXT,
                agent_key_hash TEXT,
                owner_user_id INTEGER,
                created_at TEXT NOT NULL,
                last_seen_at TEXT NOT NULL,
                FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            INSERT INTO machines_sprint11 (
                id, hostname, display_name, identifier, agent_key_hash,
                owner_user_id, created_at, last_seen_at
            )
            SELECT id, hostname, display_name, identifier, agent_key_hash,
                   owner_user_id, created_at, last_seen_at
            FROM machines;

            DROP TABLE machines;
            ALTER TABLE machines_sprint11 RENAME TO machines;
            """
        )


def _migrate_metric_samples_table(connection: sqlite3.Connection) -> None:
    columns = {row[1] for row in connection.execute("PRAGMA table_info(metric_samples)")}
    additions = {
        "disk_used_bytes": "INTEGER",
        "disk_total_bytes": "INTEGER",
        "disk_percent": "REAL",
        "disk_read_bytes": "INTEGER",
        "disk_write_bytes": "INTEGER",
        "disk_read_bytes_per_second": "REAL",
        "disk_write_bytes_per_second": "REAL",
        "network_rx_bytes": "INTEGER",
        "network_tx_bytes": "INTEGER",
        "network_rx_bytes_per_second": "REAL",
        "network_tx_bytes_per_second": "REAL",
        "uptime_seconds": "INTEGER",
        "os_name": "TEXT",
        "os_version": "TEXT",
        "agent_version": "TEXT",
        "processes_json": "TEXT",
        "drives_json": "TEXT",
        "reliability_monitoring_enabled": "INTEGER NOT NULL DEFAULT 0",
    }
    for name, column_type in additions.items():
        if name not in columns:
            connection.execute(f"ALTER TABLE metric_samples ADD COLUMN {name} {column_type}")
    connection.execute(
        """
        UPDATE metric_samples SET
            disk_used_bytes = COALESCE(disk_used_bytes, 0),
            disk_total_bytes = COALESCE(disk_total_bytes, 1),
            disk_percent = COALESCE(disk_percent, 0),
            disk_read_bytes = COALESCE(disk_read_bytes, 0),
            disk_write_bytes = COALESCE(disk_write_bytes, 0),
            disk_read_bytes_per_second = COALESCE(disk_read_bytes_per_second, 0),
            disk_write_bytes_per_second = COALESCE(disk_write_bytes_per_second, 0),
            network_rx_bytes = COALESCE(network_rx_bytes, 0),
            network_tx_bytes = COALESCE(network_tx_bytes, 0),
            network_rx_bytes_per_second = COALESCE(network_rx_bytes_per_second, 0),
            network_tx_bytes_per_second = COALESCE(network_tx_bytes_per_second, 0),
            uptime_seconds = COALESCE(uptime_seconds, 0),
            os_name = COALESCE(os_name, 'Unknown'),
            os_version = COALESCE(os_version, 'Unknown'),
            agent_version = COALESCE(agent_version, 'legacy')
        """
    )


def database_is_healthy(database_path: DatabaseTarget) -> bool:
    try:
        with closing(_connect(database_path, timeout=2)) as connection:
            row = connection.execute("SELECT 1 AS value").fetchone()
            return int(row["value"]) == 1
    except Exception:
        return False


def register_machine(
    database_path: DatabaseTarget,
    *,
    hostname: str,
    display_name: str | None,
    identifier: str,
    agent_key_hash: str,
    owner_user_id: int,
    allow_existing_relink: bool = False,
) -> dict[str, Any] | None:
    now = datetime.now(timezone.utc).isoformat()

    with closing(_connect(database_path)) as connection:
        connection.execute("BEGIN" if connection.postgres else "BEGIN IMMEDIATE")
        existing = connection.execute(
            "SELECT * FROM machines WHERE hostname = ? AND owner_user_id = ?",
            (hostname, owner_user_id),
        ).fetchone()

        if existing is not None and existing["agent_key_hash"] and not allow_existing_relink:
            connection.rollback()
            return None

        if existing is None:
            row = connection.execute(
                """
                INSERT INTO machines (
                    hostname, display_name, identifier, agent_key_hash, owner_user_id,
                    created_at, last_seen_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                RETURNING id
                """,
                (hostname, display_name, identifier, agent_key_hash, owner_user_id, now, now),
            ).fetchone()
            database_id = row["id"]
        elif existing["agent_key_hash"] and allow_existing_relink:
            database_id = existing["id"]
            connection.execute(
                """
                UPDATE machines
                SET display_name = COALESCE(?, display_name), agent_key_hash = ?,
                    last_seen_at = ?
                WHERE id = ?
                """,
                (display_name, agent_key_hash, now, database_id),
            )
        else:
            database_id = existing["id"]
            connection.execute(
                """
                UPDATE machines
                SET display_name = ?, identifier = ?, agent_key_hash = ?,
                    owner_user_id = ?, last_seen_at = ?
                WHERE id = ?
                """,
                (display_name, identifier, agent_key_hash, owner_user_id, now, database_id),
            )

        connection.commit()
        row = connection.execute(
            "SELECT id, hostname, display_name, identifier, created_at, last_seen_at FROM machines WHERE id = ?",
            (database_id,),
        ).fetchone()
        return dict(row)


def authenticate_agent(
    database_path: DatabaseTarget,
    identifier: str,
    supplied_key_hash: str,
) -> dict[str, Any] | None:
    with closing(_connect(database_path)) as connection:
        row = connection.execute(
            "SELECT id, hostname, identifier, agent_key_hash FROM machines WHERE identifier = ?",
            (identifier,),
        ).fetchone()

    if row is None or not row["agent_key_hash"]:
        return None
    if not hmac.compare_digest(row["agent_key_hash"], supplied_key_hash):
        return None
    return dict(row)


def insert_metric_sample(
    database_path: DatabaseTarget,
    machine_database_id: int,
    sample: dict[str, Any],
) -> dict[str, Any]:
    received_at = datetime.now(timezone.utc).isoformat()

    with closing(_connect(database_path)) as connection:
        if not connection.postgres:
            connection.execute("PRAGMA foreign_keys=ON;")
        previous = connection.execute(
            """
            SELECT captured_at, disk_read_bytes, disk_write_bytes,
                   network_rx_bytes, network_tx_bytes
            FROM metric_samples
            WHERE machine_id = ?
            ORDER BY id DESC
            LIMIT 1
            """,
            (machine_database_id,),
        ).fetchone()
        rates = {
            "disk_read": 0.0,
            "disk_write": 0.0,
            "network_rx": 0.0,
            "network_tx": 0.0,
        }
        if previous is not None:
            elapsed = (
                datetime.fromisoformat(sample["captured_at"])
                - datetime.fromisoformat(previous["captured_at"])
            ).total_seconds()
            if elapsed > 0:
                for rate_name, sample_name in (
                    ("disk_read", "disk_read_bytes"),
                    ("disk_write", "disk_write_bytes"),
                    ("network_rx", "network_rx_bytes"),
                    ("network_tx", "network_tx_bytes"),
                ):
                    previous_value = int(previous[sample_name] or 0)
                    current_value = int(sample.get(sample_name, 0))
                    if previous_value > 0 and current_value >= previous_value:
                        rates[rate_name] = round((current_value - previous_value) / elapsed, 2)
        connection.execute(
            "UPDATE machines SET last_seen_at = ? WHERE id = ?",
            (received_at, machine_database_id),
        )
        row = connection.execute(
            """
            INSERT INTO metric_samples (
                machine_id, captured_at, received_at, cpu_percent,
                ram_used_bytes, ram_total_bytes, ram_percent,
                disk_used_bytes, disk_total_bytes, disk_percent,
                disk_read_bytes, disk_write_bytes,
                disk_read_bytes_per_second, disk_write_bytes_per_second,
                network_rx_bytes, network_tx_bytes,
                network_rx_bytes_per_second, network_tx_bytes_per_second,
                uptime_seconds, os_name, os_version, agent_version,
                processes_json, drives_json, reliability_monitoring_enabled
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            RETURNING id
            """,
            (
                machine_database_id,
                sample["captured_at"],
                received_at,
                sample["cpu_percent"],
                sample["ram_used_bytes"],
                sample["ram_total_bytes"],
                sample["ram_percent"],
                sample["disk_used_bytes"],
                sample["disk_total_bytes"],
                sample["disk_percent"],
                sample.get("disk_read_bytes", 0),
                sample.get("disk_write_bytes", 0),
                rates["disk_read"],
                rates["disk_write"],
                sample["network_rx_bytes"],
                sample["network_tx_bytes"],
                rates["network_rx"],
                rates["network_tx"],
                sample["uptime_seconds"],
                sample["os_name"],
                sample["os_version"],
                sample["agent_version"],
                json.dumps(sample.get("top_processes", []), separators=(",", ":")),
                json.dumps(sample.get("drives", []), separators=(",", ":")),
                int(bool(sample.get("reliability_monitoring_enabled", False))),
            ),
        ).fetchone()
        sample_id = row["id"]
        _evaluate_metric_alerts(
            connection,
            machine_database_id=machine_database_id,
            captured_at=sample["captured_at"],
            sample={
                **sample,
                "disk_read_bytes_per_second": rates["disk_read"],
                "disk_write_bytes_per_second": rates["disk_write"],
                "network_rx_bytes_per_second": rates["network_rx"],
                "network_tx_bytes_per_second": rates["network_tx"],
            },
        )
        for event in sample.get("reliability_events", []):
            occurred_at = event["occurred_at"]
            if isinstance(occurred_at, datetime):
                occurred_at = occurred_at.isoformat()
            connection.execute(
                """
                INSERT INTO reliability_events (
                    machine_id, provider, event_id, record_id, level,
                    channel, occurred_at, received_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(machine_id, channel, record_id) DO NOTHING
                """,
                (
                    machine_database_id,
                    event["provider"],
                    event["event_id"],
                    event["record_id"],
                    event["level"],
                    event["channel"],
                    occurred_at,
                    received_at,
                ),
            )
        connection.commit()

    stored = get_metric_sample(database_path, sample_id)
    if stored is None:
        raise RuntimeError("Stored metric sample could not be read back")
    return stored


def _evaluate_metric_alerts(
    connection: _ConnectionAdapter,
    *,
    machine_database_id: int,
    captured_at: str,
    sample: dict[str, Any],
) -> None:
    metric_definitions = {
        "cpu_percent": (float(sample["cpu_percent"]), "cpu_percent"),
        "ram_percent": (float(sample["ram_percent"]), "ram_percent"),
        "disk_percent": (float(sample["disk_percent"]), "disk_percent"),
        "disk_activity_mib_per_second": (
            (float(sample.get("disk_read_bytes_per_second", 0)) + float(sample.get("disk_write_bytes_per_second", 0))) / 1024 ** 2,
            "(COALESCE(disk_read_bytes_per_second, 0) + COALESCE(disk_write_bytes_per_second, 0)) / 1048576.0",
        ),
        "network_activity_mib_per_second": (
            (float(sample.get("network_rx_bytes_per_second", 0)) + float(sample.get("network_tx_bytes_per_second", 0))) / 1024 ** 2,
            "(COALESCE(network_rx_bytes_per_second, 0) + COALESCE(network_tx_bytes_per_second, 0)) / 1048576.0",
        ),
    }
    rules = connection.execute(
        """
        SELECT * FROM alert_rules
        WHERE enabled = 1 AND metric != 'agent_offline_seconds'
        """
    ).fetchall()
    captured = datetime.fromisoformat(captured_at)

    for rule in rules:
        definition = metric_definitions.get(rule["metric"])
        if definition is None:
            continue
        current_value, sql_expression = definition
        active = connection.execute(
            """
            SELECT * FROM alerts
            WHERE machine_id = ? AND alert_rule_id = ?
              AND status IN ('active', 'acknowledged')
            LIMIT 1
            """,
            (machine_database_id, rule["id"]),
        ).fetchone()

        if current_value <= rule["threshold"]:
            if active is not None:
                connection.execute(
                    "UPDATE alerts SET status = 'resolved', resolved_at = ? WHERE id = ?",
                    (captured_at, active["id"]),
                )
            continue

        if active is not None:
            connection.execute(
                """
                UPDATE alerts
                SET peak_value = CASE WHEN peak_value > ? THEN peak_value ELSE ? END
                WHERE id = ?
                """,
                (current_value, current_value, active["id"]),
            )
            continue

        # Only the unbroken run of high readings matters, so find the most recent
        # normal reading first and load just the samples after it, instead of the
        # machine's whole history (up to ~20,000 rows at seven-day retention).
        last_normal = connection.execute(
            f"""
            SELECT id FROM metric_samples
            WHERE machine_id = ? AND COALESCE(({sql_expression}), 0) <= ?
            ORDER BY id DESC
            LIMIT 1
            """,
            (machine_database_id, rule["threshold"]),
        ).fetchone()
        recent = connection.execute(
            f"""
            SELECT captured_at, {sql_expression} AS metric_value FROM metric_samples
            WHERE machine_id = ? AND id > ?
            ORDER BY id DESC
            """,
            (machine_database_id, last_normal["id"] if last_normal is not None else 0),
        ).fetchall()
        consecutive_high: list[Any] = []
        for row in recent:
            if float(row["metric_value"] or 0) <= rule["threshold"]:
                break
            consecutive_high.append(row)

        if not consecutive_high:
            continue
        oldest = datetime.fromisoformat(consecutive_high[-1]["captured_at"])
        duration = (captured - oldest).total_seconds()
        if duration >= rule["minimum_duration_seconds"]:
            connection.execute(
                """
                INSERT INTO alerts (
                    machine_id, alert_rule_id, status, opened_at, peak_value
                ) VALUES (?, ?, 'active', ?, ?)
                """,
                (
                    machine_database_id,
                    rule["id"],
                    captured_at,
                    max(float(row["metric_value"] or 0) for row in consecutive_high),
                ),
            )


def get_metric_sample(database_path: DatabaseTarget, sample_id: int) -> dict[str, Any] | None:
    return _fetch_metric(database_path, "WHERE metric_samples.id = ?", (sample_id,))


def get_latest_metric_sample(
    database_path: DatabaseTarget,
    owner_user_id: int | None = None,
) -> dict[str, Any] | None:
    return _fetch_metric(
        database_path,
        "WHERE (CAST(? AS BIGINT) IS NULL OR machines.owner_user_id = ?) ORDER BY metric_samples.id DESC LIMIT 1",
        (owner_user_id, owner_user_id),
    )


def list_machines(
    database_path: DatabaseTarget,
    owner_user_id: int | None = None,
) -> list[dict[str, Any]]:
    query = """
        SELECT
            machines.identifier,
            machines.hostname,
            machines.display_name,
            machines.created_at,
            machines.last_seen_at,
            metric_samples.id AS sample_id,
            metric_samples.captured_at,
            metric_samples.received_at,
            metric_samples.cpu_percent,
            metric_samples.ram_used_bytes,
            metric_samples.ram_total_bytes,
            metric_samples.ram_percent,
            metric_samples.disk_used_bytes,
            metric_samples.disk_total_bytes,
            metric_samples.disk_percent,
            metric_samples.disk_read_bytes,
            metric_samples.disk_write_bytes,
            metric_samples.disk_read_bytes_per_second,
            metric_samples.disk_write_bytes_per_second,
            metric_samples.network_rx_bytes,
            metric_samples.network_tx_bytes,
            metric_samples.network_rx_bytes_per_second,
            metric_samples.network_tx_bytes_per_second,
            metric_samples.uptime_seconds,
            metric_samples.os_name,
            metric_samples.os_version,
            metric_samples.agent_version,
            metric_samples.processes_json,
            metric_samples.drives_json,
            metric_samples.reliability_monitoring_enabled
        FROM machines
        LEFT JOIN metric_samples ON metric_samples.id = (
            SELECT latest.id
            FROM metric_samples AS latest
            WHERE latest.machine_id = machines.id
            ORDER BY latest.id DESC
            LIMIT 1
        )
        WHERE machines.identifier IS NOT NULL
          AND (CAST(? AS BIGINT) IS NULL OR machines.owner_user_id = ?)
        ORDER BY machines.hostname COLLATE NOCASE
    """
    with closing(_connect(database_path)) as connection:
        return [
            _with_processes(dict(row))
            for row in connection.execute(query, (owner_user_id, owner_user_id)).fetchall()
        ]


def _fetch_metric(
    database_path: DatabaseTarget,
    clause: str,
    parameters: tuple[Any, ...],
) -> dict[str, Any] | None:
    query = f"""
        SELECT
            metric_samples.id,
            machines.hostname,
            metric_samples.captured_at,
            metric_samples.received_at,
            metric_samples.cpu_percent,
            metric_samples.ram_used_bytes,
            metric_samples.ram_total_bytes,
            metric_samples.ram_percent,
            metric_samples.disk_used_bytes,
            metric_samples.disk_total_bytes,
            metric_samples.disk_percent,
            metric_samples.disk_read_bytes,
            metric_samples.disk_write_bytes,
            metric_samples.disk_read_bytes_per_second,
            metric_samples.disk_write_bytes_per_second,
            metric_samples.network_rx_bytes,
            metric_samples.network_tx_bytes,
            metric_samples.network_rx_bytes_per_second,
            metric_samples.network_tx_bytes_per_second,
            metric_samples.uptime_seconds,
            metric_samples.os_name,
            metric_samples.os_version,
            metric_samples.agent_version,
            metric_samples.processes_json,
            metric_samples.drives_json,
            metric_samples.reliability_monitoring_enabled
        FROM metric_samples
        JOIN machines ON machines.id = metric_samples.machine_id
        {clause}
    """
    with closing(_connect(database_path)) as connection:
        row = connection.execute(query, parameters).fetchone()
        return _with_processes(dict(row)) if row is not None else None


def _with_processes(record: dict[str, Any]) -> dict[str, Any]:
    raw = record.pop("processes_json", None)
    try:
        record["top_processes"] = json.loads(raw) if raw else []
    except (TypeError, json.JSONDecodeError):
        record["top_processes"] = []
    raw_drives = record.pop("drives_json", None)
    try:
        record["drives"] = json.loads(raw_drives) if raw_drives else []
    except (TypeError, json.JSONDecodeError):
        record["drives"] = []
    return record


def get_machine_metric_history(
    database_path: DatabaseTarget,
    identifier: str,
    hours: int,
    limit: int,
    owner_user_id: int | None = None,
) -> list[dict[str, Any]]:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
    query = """
        SELECT
            metric_samples.id, machines.hostname, metric_samples.captured_at,
            metric_samples.received_at, metric_samples.cpu_percent,
            metric_samples.ram_used_bytes, metric_samples.ram_total_bytes,
            metric_samples.ram_percent, metric_samples.disk_used_bytes,
            metric_samples.disk_total_bytes, metric_samples.disk_percent,
            metric_samples.disk_read_bytes, metric_samples.disk_write_bytes,
            metric_samples.disk_read_bytes_per_second,
            metric_samples.disk_write_bytes_per_second,
            metric_samples.network_rx_bytes, metric_samples.network_tx_bytes,
            metric_samples.network_rx_bytes_per_second,
            metric_samples.network_tx_bytes_per_second,
            metric_samples.uptime_seconds, metric_samples.os_name,
            metric_samples.os_version, metric_samples.agent_version
        FROM metric_samples
        JOIN machines ON machines.id = metric_samples.machine_id
        WHERE machines.identifier = ? AND metric_samples.captured_at >= ?
          AND (CAST(? AS BIGINT) IS NULL OR machines.owner_user_id = ?)
        ORDER BY metric_samples.id DESC
        LIMIT ?
    """
    with closing(_connect(database_path)) as connection:
        rows = connection.execute(
            query,
            (identifier, cutoff, owner_user_id, owner_user_id, limit),
        ).fetchall()
        return [dict(row) for row in reversed(rows)]


def list_metric_timestamps(
    database_path: DatabaseTarget,
    identifier: str,
    hours: int,
    owner_user_id: int | None = None,
) -> list[str]:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
    with closing(_connect(database_path)) as connection:
        rows = connection.execute(
            """
            SELECT metric_samples.captured_at
            FROM metric_samples
            JOIN machines ON machines.id = metric_samples.machine_id
            WHERE machines.identifier = ? AND metric_samples.captured_at >= ?
              AND (CAST(? AS BIGINT) IS NULL OR machines.owner_user_id = ?)
            ORDER BY metric_samples.captured_at ASC
            LIMIT 20160
            """,
            (identifier, cutoff, owner_user_id, owner_user_id),
        ).fetchall()
        return [str(row["captured_at"]) for row in rows]


def list_baseline_samples(
    database_path: DatabaseTarget,
    identifier: str,
    hours: int,
    owner_user_id: int | None = None,
) -> list[dict[str, Any]]:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
    query = """
        SELECT metric_samples.cpu_percent, metric_samples.ram_percent,
               COALESCE(metric_samples.disk_read_bytes_per_second, 0) AS disk_read_bytes_per_second,
               COALESCE(metric_samples.disk_write_bytes_per_second, 0) AS disk_write_bytes_per_second,
               COALESCE(metric_samples.network_rx_bytes_per_second, 0) AS network_rx_bytes_per_second,
               COALESCE(metric_samples.network_tx_bytes_per_second, 0) AS network_tx_bytes_per_second
        FROM metric_samples
        JOIN machines ON machines.id = metric_samples.machine_id
        WHERE machines.identifier = ? AND metric_samples.captured_at >= ?
          AND (CAST(? AS BIGINT) IS NULL OR machines.owner_user_id = ?)
        ORDER BY metric_samples.id DESC
        LIMIT 20160
    """
    with closing(_connect(database_path)) as connection:
        return [
            dict(row)
            for row in connection.execute(
                query,
                (identifier, cutoff, owner_user_id, owner_user_id),
            ).fetchall()
        ]


def get_machine_daily_summary(
    database_path: DatabaseTarget,
    identifier: str,
    owner_user_id: int | None = None,
    hours: int = 24,
) -> dict[str, Any] | None:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
    with closing(_connect(database_path)) as connection:
        machine = connection.execute(
            """
            SELECT id, identifier, hostname, display_name
            FROM machines
            WHERE identifier = ?
              AND (CAST(? AS BIGINT) IS NULL OR owner_user_id = ?)
            """,
            (identifier, owner_user_id, owner_user_id),
        ).fetchone()
        if machine is None:
            return None

        machine_id = int(machine["id"])
        metrics = connection.execute(
            """
            SELECT COUNT(*) AS sample_count,
                   AVG(cpu_percent) AS average_cpu_percent,
                   MAX(cpu_percent) AS peak_cpu_percent,
                   AVG(ram_percent) AS average_ram_percent,
                   MAX(ram_percent) AS peak_ram_percent,
                   MAX(disk_percent) AS peak_disk_percent,
                   MIN(captured_at) AS first_sample_at,
                   MAX(captured_at) AS latest_sample_at
            FROM metric_samples
            WHERE machine_id = ? AND captured_at >= ?
            """,
            (machine_id, cutoff),
        ).fetchone()
        activity = connection.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM alerts
                 WHERE machine_id = ? AND opened_at >= ?) AS alerts_opened,
                (SELECT COUNT(*) FROM alerts
                 WHERE machine_id = ? AND resolved_at >= ?) AS alerts_resolved,
                (SELECT COUNT(*) FROM alerts
                 WHERE machine_id = ? AND status IN ('active', 'acknowledged')) AS active_alerts,
                (SELECT COUNT(*) FROM reliability_events
                 WHERE machine_id = ? AND occurred_at >= ?) AS reliability_events
            """,
            (
                machine_id,
                cutoff,
                machine_id,
                cutoff,
                machine_id,
                machine_id,
                cutoff,
            ),
        ).fetchone()
        return {
            "machine_id": str(machine["identifier"]),
            "hostname": str(machine["hostname"]),
            "display_name": machine["display_name"],
            **dict(metrics),
            **dict(activity),
        }


def list_reliability_events(
    database_path: DatabaseTarget,
    identifier: str,
    hours: int,
    owner_user_id: int | None = None,
    limit: int = 50,
) -> list[dict[str, Any]]:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
    query = """
        SELECT reliability_events.id, machines.identifier AS machine_id,
               machines.hostname, reliability_events.provider,
               reliability_events.event_id, reliability_events.record_id,
               reliability_events.level, reliability_events.channel,
               reliability_events.occurred_at, reliability_events.received_at
        FROM reliability_events
        JOIN machines ON machines.id = reliability_events.machine_id
        WHERE machines.identifier = ? AND reliability_events.occurred_at >= ?
          AND (CAST(? AS BIGINT) IS NULL OR machines.owner_user_id = ?)
        ORDER BY reliability_events.occurred_at DESC
        LIMIT ?
    """
    with closing(_connect(database_path)) as connection:
        return [
            dict(row)
            for row in connection.execute(
                query,
                (identifier, cutoff, owner_user_id, owner_user_id, limit),
            ).fetchall()
        ]


def get_alert_rules(database_path: DatabaseTarget) -> list[dict[str, Any]]:
    with closing(_connect(database_path)) as connection:
        return [
            {**dict(row), "enabled": bool(row["enabled"])}
            for row in connection.execute("SELECT * FROM alert_rules ORDER BY id")
        ]


def update_alert_rule(
    database_path: DatabaseTarget,
    rule_id: int,
    values: dict[str, Any],
) -> dict[str, Any] | None:
    with closing(_connect(database_path)) as connection:
        cursor = connection.execute(
            """
            UPDATE alert_rules
            SET threshold = ?, minimum_duration_seconds = ?, severity = ?, enabled = ?
            WHERE id = ?
            """,
            (
                values["threshold"],
                values["minimum_duration_seconds"],
                values["severity"],
                int(values["enabled"]),
                rule_id,
            ),
        )
        if not values["enabled"]:
            connection.execute(
                """
                UPDATE alerts SET status = 'resolved', resolved_at = ?
                WHERE alert_rule_id = ? AND status IN ('active', 'acknowledged')
                """,
                (datetime.now(timezone.utc).isoformat(), rule_id),
            )
        connection.commit()
        if cursor.rowcount == 0:
            return None
        row = connection.execute("SELECT * FROM alert_rules WHERE id = ?", (rule_id,)).fetchone()
        return {**dict(row), "enabled": bool(row["enabled"])}


def _sync_offline_alerts(connection: _ConnectionAdapter) -> None:
    now = datetime.now(timezone.utc)
    rules = connection.execute(
        "SELECT * FROM alert_rules WHERE enabled = 1 AND metric = 'agent_offline_seconds'"
    ).fetchall()
    if not rules:
        return
    machines = connection.execute(
        "SELECT id, last_seen_at FROM machines WHERE identifier IS NOT NULL"
    ).fetchall()
    for rule in rules:
        for machine in machines:
            age_seconds = max(0.0, (now - datetime.fromisoformat(machine["last_seen_at"])).total_seconds())
            active = connection.execute(
                """
                SELECT * FROM alerts
                WHERE machine_id = ? AND alert_rule_id = ?
                  AND status IN ('active', 'acknowledged')
                LIMIT 1
                """,
                (machine["id"], rule["id"]),
            ).fetchone()
            if age_seconds <= float(rule["threshold"]):
                if active is not None:
                    connection.execute(
                        "UPDATE alerts SET status = 'resolved', resolved_at = ? WHERE id = ?",
                        (now.isoformat(), active["id"]),
                    )
                continue
            if active is not None:
                connection.execute(
                    "UPDATE alerts SET peak_value = CASE WHEN peak_value > ? THEN peak_value ELSE ? END WHERE id = ?",
                    (age_seconds, age_seconds, active["id"]),
                )
                continue
            if age_seconds >= float(rule["threshold"]) + float(rule["minimum_duration_seconds"]):
                connection.execute(
                    """
                    INSERT INTO alerts (machine_id, alert_rule_id, status, opened_at, peak_value)
                    VALUES (?, ?, 'active', ?, ?)
                    """,
                    (machine["id"], rule["id"], now.isoformat(), age_seconds),
                )


def claim_alert_emails(database_path: DatabaseTarget, opened_since: str) -> list[dict[str, Any]]:
    """Return alerts that should be emailed now, and record them so each is sent only once.

    An alert qualifies when it is still active, opened at or after `opened_since`, and the
    computer's owner turned on email alerts for its severity and has a verified email.
    """
    with closing(_connect(database_path)) as connection:
        _sync_offline_alerts(connection)
        rows = [
            dict(row)
            for row in connection.execute(
                """
                SELECT alerts.id AS alert_id, alerts.opened_at, alerts.peak_value,
                       alert_rules.name AS rule_name, alert_rules.metric,
                       alert_rules.threshold, alert_rules.severity,
                       machines.hostname, machines.display_name AS machine_display_name,
                       users.email, users.display_name AS user_display_name
                FROM alerts
                JOIN alert_rules ON alert_rules.id = alerts.alert_rule_id
                JOIN machines ON machines.id = alerts.machine_id
                JOIN users ON users.id = machines.owner_user_id
                JOIN notification_preferences prefs ON prefs.user_id = users.id
                WHERE alerts.status = 'active'
                  AND alerts.opened_at >= ?
                  AND prefs.email_alerts_enabled = 1
                  AND users.is_active = 1
                  AND users.email IS NOT NULL
                  AND users.email_verified = 1
                  AND ((alert_rules.severity = 'critical' AND prefs.notify_critical = 1)
                    OR (alert_rules.severity = 'warning' AND prefs.notify_warning = 1))
                  AND NOT EXISTS (SELECT 1 FROM alert_emails WHERE alert_emails.alert_id = alerts.id)
                ORDER BY alerts.id
                """,
                (opened_since,),
            )
        ]
        now = datetime.now(timezone.utc).isoformat()
        for row in rows:
            connection.execute(
                "INSERT INTO alert_emails (alert_id, recipient, sent_at) VALUES (?, ?, ?)",
                (row["alert_id"], row["email"], now),
            )
        connection.commit()
        return rows


def users_due_for_weekly_summary(database_path: DatabaseTarget, sent_before: str) -> list[dict[str, Any]]:
    """Users who turned on the weekly summary, have a verified email, and were not sent one since `sent_before`."""
    with closing(_connect(database_path)) as connection:
        return [
            dict(row)
            for row in connection.execute(
                """
                SELECT users.id, users.email, users.display_name
                FROM users
                JOIN notification_preferences prefs ON prefs.user_id = users.id
                LEFT JOIN summary_emails ON summary_emails.user_id = users.id
                WHERE prefs.weekly_summary_enabled = 1
                  AND users.is_active = 1
                  AND users.email IS NOT NULL
                  AND users.email_verified = 1
                  AND (summary_emails.last_sent_at IS NULL OR summary_emails.last_sent_at < ?)
                ORDER BY users.id
                """,
                (sent_before,),
            )
        ]


def record_weekly_summary_sent(database_path: DatabaseTarget, user_id: int) -> None:
    now = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        connection.execute(
            """
            INSERT INTO summary_emails (user_id, last_sent_at) VALUES (?, ?)
            ON CONFLICT(user_id) DO UPDATE SET last_sent_at = excluded.last_sent_at
            """,
            (user_id, now),
        )
        connection.commit()


def get_weekly_summary(database_path: DatabaseTarget, user_id: int, days: int = 7) -> dict[str, Any]:
    """Per-computer figures for one user's weekly health summary."""
    now = datetime.now(timezone.utc)
    since = (now - timedelta(days=days)).isoformat()
    online_cutoff = (now - timedelta(seconds=90)).isoformat()
    with closing(_connect(database_path)) as connection:
        _sync_offline_alerts(connection)
        connection.commit()
        machines = [
            dict(row)
            for row in connection.execute(
                """
                SELECT machines.id, machines.hostname, machines.display_name, machines.last_seen_at,
                       AVG(samples.cpu_percent) AS average_cpu, MAX(samples.cpu_percent) AS peak_cpu,
                       AVG(samples.ram_percent) AS average_ram,
                       (SELECT disk_percent FROM metric_samples latest
                        WHERE latest.machine_id = machines.id ORDER BY latest.id DESC LIMIT 1) AS disk_percent,
                       (SELECT COUNT(*) FROM alerts
                        WHERE alerts.machine_id = machines.id AND alerts.status IN ('active', 'acknowledged')) AS open_alerts,
                       (SELECT COUNT(*) FROM alerts
                        WHERE alerts.machine_id = machines.id AND alerts.opened_at >= ?) AS alerts_this_week
                FROM machines
                LEFT JOIN metric_samples samples
                  ON samples.machine_id = machines.id AND samples.captured_at >= ?
                WHERE machines.owner_user_id = ? AND machines.identifier IS NOT NULL
                GROUP BY machines.id, machines.hostname, machines.display_name, machines.last_seen_at
                ORDER BY machines.id
                """,
                (since, since, user_id),
            )
        ]
    for machine in machines:
        machine["online"] = machine["last_seen_at"] >= online_cutoff
    return {"days": days, "generated_at": now.isoformat(), "machines": machines}


def get_alerts(
    database_path: DatabaseTarget,
    limit: int = 100,
    owner_user_id: int | None = None,
    status_filter: str | None = None,
    severity_filter: str | None = None,
    machine_identifier: str | None = None,
) -> list[dict[str, Any]]:
    query = """
        SELECT alerts.id, machines.identifier AS machine_id, machines.hostname,
               alert_rules.name AS rule_name, alert_rules.metric,
               alert_rules.threshold, alert_rules.severity,
               alerts.status, alerts.opened_at, alerts.acknowledged_at,
               alerts.resolved_at, alerts.peak_value
        FROM alerts
        JOIN machines ON machines.id = alerts.machine_id
        JOIN alert_rules ON alert_rules.id = alerts.alert_rule_id
        WHERE (CAST(? AS BIGINT) IS NULL OR machines.owner_user_id = ?)
          AND (? IS NULL OR alerts.status = ?)
          AND (? IS NULL OR alert_rules.severity = ?)
          AND (? IS NULL OR machines.identifier = ?)
        ORDER BY alerts.id DESC
        LIMIT ?
    """
    with closing(_connect(database_path)) as connection:
        _sync_offline_alerts(connection)
        connection.commit()
        return [
            dict(row)
            for row in connection.execute(
                query,
                (
                    owner_user_id,
                    owner_user_id,
                    status_filter,
                    status_filter,
                    severity_filter,
                    severity_filter,
                    machine_identifier,
                    machine_identifier,
                    limit,
                ),
            )
        ]


def get_alert_context(
    database_path: DatabaseTarget,
    alert_id: int,
    owner_user_id: int | None = None,
) -> dict[str, Any] | None:
    with closing(_connect(database_path)) as connection:
        alert_row = connection.execute(
            """
            SELECT alerts.id, alerts.machine_id AS machine_database_id,
                   machines.identifier AS machine_id, machines.hostname,
                   alert_rules.name AS rule_name, alert_rules.metric,
                   alert_rules.threshold, alert_rules.severity,
                   alerts.status, alerts.opened_at, alerts.acknowledged_at,
                   alerts.resolved_at, alerts.peak_value
            FROM alerts
            JOIN machines ON machines.id = alerts.machine_id
            JOIN alert_rules ON alert_rules.id = alerts.alert_rule_id
            WHERE alerts.id = ?
              AND (CAST(? AS BIGINT) IS NULL OR machines.owner_user_id = ?)
            """,
            (alert_id, owner_user_id, owner_user_id),
        ).fetchone()
        if alert_row is None:
            return None

        alert = dict(alert_row)
        machine_database_id = int(alert.pop("machine_database_id"))
        opened_at = datetime.fromisoformat(str(alert["opened_at"]))
        window_start = opened_at - timedelta(minutes=10)
        window_end = opened_at + timedelta(minutes=10)
        samples = connection.execute(
            """
            SELECT metric_samples.id, machines.hostname,
                   metric_samples.captured_at, metric_samples.received_at,
                   metric_samples.cpu_percent, metric_samples.ram_used_bytes,
                   metric_samples.ram_total_bytes, metric_samples.ram_percent,
                   metric_samples.disk_used_bytes, metric_samples.disk_total_bytes,
                   metric_samples.disk_percent, metric_samples.disk_read_bytes,
                   metric_samples.disk_write_bytes,
                   metric_samples.disk_read_bytes_per_second,
                   metric_samples.disk_write_bytes_per_second,
                   metric_samples.network_rx_bytes, metric_samples.network_tx_bytes,
                   metric_samples.network_rx_bytes_per_second,
                   metric_samples.network_tx_bytes_per_second,
                   metric_samples.uptime_seconds, metric_samples.os_name,
                   metric_samples.os_version, metric_samples.agent_version,
                   metric_samples.processes_json, metric_samples.drives_json,
                   metric_samples.reliability_monitoring_enabled
            FROM metric_samples
            JOIN machines ON machines.id = metric_samples.machine_id
            WHERE metric_samples.machine_id = ?
              AND metric_samples.captured_at BETWEEN ? AND ?
            ORDER BY metric_samples.captured_at ASC
            LIMIT 120
            """,
            (machine_database_id, window_start.isoformat(), window_end.isoformat()),
        ).fetchall()
        events = connection.execute(
            """
            SELECT reliability_events.id, machines.identifier AS machine_id,
                   machines.hostname, reliability_events.provider,
                   reliability_events.event_id, reliability_events.record_id,
                   reliability_events.level, reliability_events.channel,
                   reliability_events.occurred_at, reliability_events.received_at
            FROM reliability_events
            JOIN machines ON machines.id = reliability_events.machine_id
            WHERE reliability_events.machine_id = ?
              AND reliability_events.occurred_at BETWEEN ? AND ?
            ORDER BY reliability_events.occurred_at ASC
            LIMIT 20
            """,
            (machine_database_id, window_start.isoformat(), window_end.isoformat()),
        ).fetchall()
        return {
            "alert": alert,
            "samples": [_with_processes(dict(row)) for row in samples],
            "reliability_events": [dict(row) for row in events],
            "window_start": window_start.isoformat(),
            "window_end": window_end.isoformat(),
        }


def acknowledge_alert(
    database_path: DatabaseTarget,
    alert_id: int,
    owner_user_id: int | None = None,
) -> dict[str, Any] | None:
    acknowledged_at = datetime.now(timezone.utc).isoformat()
    with closing(_connect(database_path)) as connection:
        cursor = connection.execute(
            """
            UPDATE alerts SET status = 'acknowledged', acknowledged_at = ?
            WHERE id = ? AND status = 'active'
              AND EXISTS (
                  SELECT 1 FROM machines
                  WHERE machines.id = alerts.machine_id
                    AND (CAST(? AS BIGINT) IS NULL OR machines.owner_user_id = ?)
              )
            """,
            (acknowledged_at, alert_id, owner_user_id, owner_user_id),
        )
        connection.commit()
        if cursor.rowcount == 0:
            return None
    return next(
        (
            alert
            for alert in get_alerts(database_path, owner_user_id=owner_user_id)
            if alert["id"] == alert_id
        ),
        None,
    )


def get_report_samples(
    database_path: DatabaseTarget,
    *,
    machine_identifier: str | None,
    hours: int,
    owner_user_id: int | None = None,
) -> list[dict[str, Any]]:
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
    query = """
        SELECT machines.identifier AS machine_id, machines.hostname,
               metric_samples.captured_at, metric_samples.cpu_percent,
               metric_samples.ram_percent, metric_samples.ram_used_bytes,
               metric_samples.ram_total_bytes, metric_samples.disk_percent,
               metric_samples.disk_used_bytes, metric_samples.disk_total_bytes,
               metric_samples.network_rx_bytes, metric_samples.network_tx_bytes,
               metric_samples.uptime_seconds, metric_samples.os_name,
               metric_samples.os_version, metric_samples.agent_version
        FROM metric_samples
        JOIN machines ON machines.id = metric_samples.machine_id
        WHERE metric_samples.captured_at >= ?
          AND (CAST(? AS TEXT) IS NULL OR machines.identifier = ?)
          AND (CAST(? AS BIGINT) IS NULL OR machines.owner_user_id = ?)
        ORDER BY machines.hostname COLLATE NOCASE, metric_samples.captured_at
    """
    with closing(_connect(database_path)) as connection:
        return [
            dict(row)
            for row in connection.execute(
                query,
                (
                    cutoff,
                    machine_identifier,
                    machine_identifier,
                    owner_user_id,
                    owner_user_id,
                ),
            )
        ]
