import sqlite3
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi.testclient import TestClient

import app.main as main_module
from app.main import build_public_readiness, classify_agent_version, validate_public_deployment
from app.config import Settings
from app.database import (
    POSTGRES_SCHEMA,
    _postgres_sql,
    initialize_database,
    prune_expired_security_records,
    prune_old_metric_samples,
    reset_admin_password,
)
from app.security import hash_password


class AdminTestClient(TestClient):
    def __enter__(self) -> TestClient:
        client = super().__enter__()
        response = client.post(
            "/api/v1/auth/setup",
            json={
                "username": "admin",
                "display_name": "Test Administrator",
                "password": "correct-horse-battery-staple",
                "role": "admin",
            },
        )
        assert response.status_code == 201
        return client


def build_client(tmp_path: Path, *, authenticated: bool = True) -> TestClient:
    main_module.settings = Settings(
        host="127.0.0.1",
        port=8000,
        database_path=tmp_path / "test.db",
        email_outbox_path=tmp_path / "email-outbox.log",
        backup_directory=tmp_path / "backups",
    )
    client_type = AdminTestClient if authenticated else TestClient
    return client_type(main_module.app)


def sample_payload(hostname: str = "test-machine") -> dict[str, object]:
    return {
        "hostname": hostname,
        "captured_at": datetime.now(timezone.utc).isoformat(),
        "cpu_percent": 42.5,
        "ram_used_bytes": 4_000_000_000,
        "ram_total_bytes": 8_000_000_000,
        "ram_percent": 50.0,
        "disk_used_bytes": 100_000_000_000,
        "disk_total_bytes": 500_000_000_000,
        "disk_percent": 20.0,
        "network_rx_bytes": 123_456,
        "network_tx_bytes": 78_900,
        "uptime_seconds": 3600,
        "os_name": "Windows",
        "os_version": "11",
        "agent_version": "0.4.0",
    }


def test_security_headers_are_applied(tmp_path: Path) -> None:
    with build_client(tmp_path, authenticated=False) as client:
        response = client.get("/api/health")
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["x-frame-options"] == "DENY"
        assert response.headers["cross-origin-opener-policy"] == "same-origin"
        assert response.headers["x-permitted-cross-domain-policies"] == "none"


def test_public_deployment_readiness_requires_complete_email_delivery(tmp_path: Path) -> None:
    agent_bundle = tmp_path / "SysWatch-Agent-Windows.zip"
    agent_bundle.write_bytes(b"PK-test")
    database_url = "postgresql://example.invalid/syswatch"
    public_settings = Settings(
        host="0.0.0.0",
        port=8000,
        database_path=database_url,
        database_url=database_url,
        secure_cookies=True,
        setup_token="a" * 40,
        public_url="https://syswatch.example.com",
        agent_download_path=agent_bundle,
        public_deployment=True,
        email_delivery="smtp",
        smtp_host="smtp.example.com",
        smtp_port=587,
        smtp_username="apikey",
        smtp_password="secret-value",
        smtp_from="SysWatch <no-reply@example.com>",
        smtp_security="starttls",
    )
    readiness = build_public_readiness(public_settings)
    checks = {check.key: check for check in readiness.checks}

    assert readiness.ready is True
    assert checks["database"].passed is True
    assert checks["https"].passed is True
    assert checks["cookies"].passed is True
    assert checks["setup_secret"].passed is True
    assert checks["agent_bundle"].passed is True
    assert checks["privacy_pages"].passed is True
    assert checks["email_delivery"].passed is True
    validate_public_deployment(public_settings)

    incomplete_settings = Settings(
        host="0.0.0.0",
        port=8000,
        database_path=database_url,
        database_url=database_url,
        secure_cookies=True,
        setup_token="a" * 40,
        public_url="https://syswatch.example.com",
        agent_download_path=agent_bundle,
        public_deployment=True,
        email_delivery="smtp",
    )
    try:
        validate_public_deployment(incomplete_settings)
    except RuntimeError as error:
        assert "Transactional email delivery" in str(error)
    else:
        raise AssertionError("Unsafe public deployment should have been blocked")

    local_settings = Settings(host="127.0.0.1", port=8000, database_path=tmp_path / "local.db")
    validate_public_deployment(local_settings)


def test_windows_agent_download_requires_login_and_serves_bundle(tmp_path: Path) -> None:
    archive_path = tmp_path / "SysWatch-Agent-Windows.zip"
    archive_path.write_bytes(b"PK\x05\x06" + (b"\x00" * 18))
    main_module.settings = Settings(
        host="127.0.0.1",
        port=8000,
        database_path=tmp_path / "download.db",
        agent_download_path=archive_path,
    )

    with TestClient(main_module.app) as anonymous_client:
        assert anonymous_client.get("/api/v1/downloads/agent/windows").status_code == 401
        assert anonymous_client.get("/api/v1/agent/release").status_code == 401

    with AdminTestClient(main_module.app) as authenticated_client:
        response = authenticated_client.get("/api/v1/downloads/agent/windows")

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"
    assert "SysWatch-Agent-Windows.zip" in response.headers["content-disposition"]


def test_windows_agent_download_redirects_or_explains_when_not_bundled(tmp_path: Path) -> None:
    missing = tmp_path / "missing.zip"
    main_module.settings = Settings(
        host="127.0.0.1", port=8000, database_path=tmp_path / "redirect.db",
        agent_download_path=missing,
        agent_download_url="https://downloads.example.com/SysWatch-Agent-Windows.zip",
    )
    with AdminTestClient(main_module.app) as client:
        redirected = client.get("/api/v1/downloads/agent/windows", follow_redirects=False)
        release = client.get("/api/v1/agent/release")
    assert redirected.status_code == 302
    assert redirected.headers["location"] == "https://downloads.example.com/SysWatch-Agent-Windows.zip"
    assert release.json()["download_available"] is True

    main_module.settings = Settings(
        host="127.0.0.1", port=8000, database_path=tmp_path / "unavailable.db",
        agent_download_path=missing,
    )
    with AdminTestClient(main_module.app) as client:
        unavailable = client.get("/api/v1/downloads/agent/windows")
        release = client.get("/api/v1/agent/release")
    assert unavailable.status_code == 503
    assert "not set up" in unavailable.json()["detail"]
    assert release.json()["download_available"] is False


def test_registered_agent_can_submit_and_appear_in_machine_list(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        registration = client.post(
            "/api/v1/agent/register",
            json={"hostname": "test-machine", "display_name": "Test PC"},
        )
        credentials = registration.json()
        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        created = client.post(
            "/api/v1/agent/metrics",
            json=sample_payload(),
            headers=headers,
        )
        machines = client.get("/api/v1/machines")
        release = client.get("/api/v1/agent/release")
        history = client.get(
            f"/api/v1/machines/{credentials['machine_id']}/metrics?hours=1"
        )

    assert registration.status_code == 201
    assert created.status_code == 201
    assert machines.status_code == 200
    assert machines.json()[0]["hostname"] == "test-machine"
    assert machines.json()[0]["cpu_percent"] == 42.5
    assert machines.json()[0]["agent_compatibility"] == "update_available"
    assert release.status_code == 200
    release_body = release.json()
    assert isinstance(release_body.pop("download_available"), bool)
    assert release_body == {
        "recommended_version": "0.24.1",
        "minimum_supported_version": "0.4.0",
        "download_url": "/api/v1/downloads/agent/windows",
        "automatic_updates": False,
    }
    assert history.status_code == 200
    assert history.json()[0]["cpu_percent"] == 42.5


def test_agent_version_classification_is_semantic_and_conservative() -> None:
    assert classify_agent_version(None) == "unknown"
    assert classify_agent_version("not-a-version") == "unknown"
    assert classify_agent_version("0.3.9") == "unsupported"
    assert classify_agent_version("0.4.0") == "update_available"
    assert classify_agent_version("0.21.9") == "update_available"
    assert classify_agent_version("0.22.0") == "update_available"
    assert classify_agent_version("0.23.0") == "update_available"
    assert classify_agent_version("0.24.0") == "update_available"
    assert classify_agent_version("0.24.1") == "current"
    assert classify_agent_version("v0.24.1-beta.1") == "current"


def test_owner_can_rename_and_remove_machine_with_telemetry(tmp_path: Path) -> None:
    database_path = tmp_path / "test.db"
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "managed-machine"},
        ).json()
        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        assert client.post(
            "/api/v1/agent/metrics",
            json=sample_payload("managed-machine"),
            headers=headers,
        ).status_code == 201

        renamed = client.patch(
            f"/api/v1/machines/{credentials['machine_id']}",
            json={"display_name": "Design workstation"},
        )
        assert renamed.status_code == 200
        assert renamed.json()["display_name"] == "Design workstation"
        assert client.get("/api/v1/machines").json()[0]["display_name"] == "Design workstation"

        removed = client.delete(f"/api/v1/machines/{credentials['machine_id']}")
        assert removed.status_code == 204
        assert client.get("/api/v1/machines").json() == []
        assert client.post(
            "/api/v1/agent/metrics",
            json=sample_payload("managed-machine"),
            headers=headers,
        ).status_code == 401

        actions = [entry["action"] for entry in client.get("/api/v1/admin/audit-logs").json()]
        assert "device.renamed" in actions
        assert "device.removed" in actions

    with sqlite3.connect(database_path) as connection:
        assert connection.execute("SELECT COUNT(*) FROM machines").fetchone()[0] == 0
        assert connection.execute("SELECT COUNT(*) FROM metric_samples").fetchone()[0] == 0


def test_owner_can_clear_history_without_disconnect_machine(tmp_path: Path) -> None:
    database_path = tmp_path / "test.db"
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "privacy-machine"},
        ).json()
        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        payload = sample_payload("privacy-machine")
        payload["reliability_monitoring_enabled"] = True
        payload["reliability_events"] = [{
            "provider": "Microsoft-Windows-Kernel-Power",
            "event_id": 41,
            "record_id": 5001,
            "level": 1,
            "channel": "System",
            "occurred_at": datetime.now(timezone.utc).isoformat(),
        }]
        assert client.post("/api/v1/agent/metrics", json=payload, headers=headers).status_code == 201
        with sqlite3.connect(database_path) as connection:
            machine_database_id = connection.execute(
                "SELECT id FROM machines WHERE identifier = ?",
                (credentials["machine_id"],),
            ).fetchone()[0]
            connection.execute(
                """
                INSERT INTO alerts (machine_id, alert_rule_id, status, opened_at, peak_value)
                VALUES (?, 1, 'resolved', ?, 95)
                """,
                (machine_database_id, datetime.now(timezone.utc).isoformat()),
            )
            connection.commit()

        assert client.request(
            "DELETE",
            f"/api/v1/machines/{credentials['machine_id']}/telemetry",
            json={"confirmation": "WRONG"},
        ).status_code == 422
        cleared = client.request(
            "DELETE",
            f"/api/v1/machines/{credentials['machine_id']}/telemetry",
            json={"confirmation": "CLEAR"},
        )
        assert cleared.status_code == 200
        assert cleared.json()["metric_samples_deleted"] == 1
        assert cleared.json()["reliability_events_deleted"] == 1
        assert cleared.json()["alerts_deleted"] == 1
        machine = client.get("/api/v1/machines").json()[0]
        assert machine["machine_id"] == credentials["machine_id"]
        assert machine["sample_id"] is None

        next_payload = sample_payload("privacy-machine")
        next_payload["captured_at"] = (datetime.now(timezone.utc) + timedelta(seconds=1)).isoformat()
        assert client.post("/api/v1/agent/metrics", json=next_payload, headers=headers).status_code == 201
        assert client.get("/api/v1/machines").json()[0]["sample_id"] is not None
        actions = [entry["action"] for entry in client.get("/api/v1/admin/audit-logs").json()]
        assert "device.telemetry_cleared" in actions


def test_invalid_agent_key_is_rejected(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        registration = client.post(
            "/api/v1/agent/register",
            json={"hostname": "test-machine"},
        ).json()
        response = client.post(
            "/api/v1/agent/metrics",
            json=sample_payload(),
            headers={
                "X-Machine-ID": registration["machine_id"],
                "X-Agent-Key": "invalid-key",
            },
        )

    assert response.status_code == 401


def test_opt_in_process_diagnostics_round_trip_without_extra_details(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "diagnostic-machine"},
        ).json()
        payload = sample_payload("diagnostic-machine")
        payload["top_processes"] = [
            {
                "pid": 321,
                "name": "ExampleApp.exe",
                "cpu_percent": 18.5,
                "memory_percent": 7.25,
                "memory_bytes": 600_000_000,
            }
        ]
        submitted = client.post(
            "/api/v1/agent/metrics",
            json=payload,
            headers={
                "X-Machine-ID": credentials["machine_id"],
                "X-Agent-Key": credentials["agent_key"],
            },
        )
        machines = client.get("/api/v1/machines")

    assert submitted.status_code == 201
    assert submitted.json()["top_processes"] == payload["top_processes"]
    assert machines.status_code == 200
    assert machines.json()[0]["top_processes"] == payload["top_processes"]
    assert set(machines.json()[0]["top_processes"][0]) == {
        "pid", "name", "cpu_percent", "memory_percent", "memory_bytes"
    }


def test_activity_rates_and_drive_capacity_are_calculated_from_agent_counters(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "rate-machine"},
        ).json()
        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        started = datetime.now(timezone.utc)
        first = sample_payload("rate-machine")
        first.update({
            "captured_at": started.isoformat(),
            "disk_read_bytes": 1_000,
            "disk_write_bytes": 2_000,
            "network_rx_bytes": 5_000,
            "network_tx_bytes": 8_000,
        })
        second = sample_payload("rate-machine")
        second.update({
            "captured_at": (started + timedelta(seconds=10)).isoformat(),
            "disk_read_bytes": 11_000,
            "disk_write_bytes": 7_000,
            "network_rx_bytes": 25_000,
            "network_tx_bytes": 18_000,
            "drives": [{
                "mountpoint": "C:\\",
                "total_bytes": 500_000,
                "used_bytes": 300_000,
                "percent": 60.0,
            }],
        })
        baseline = client.post("/api/v1/agent/metrics", json=first, headers=headers)
        assert baseline.status_code == 201
        assert baseline.json()["disk_read_bytes_per_second"] == 0
        assert baseline.json()["network_rx_bytes_per_second"] == 0
        submitted = client.post("/api/v1/agent/metrics", json=second, headers=headers)
        machine = client.get("/api/v1/machines").json()[0]

    assert submitted.status_code == 201
    assert submitted.json()["disk_read_bytes_per_second"] == 1_000
    assert submitted.json()["disk_write_bytes_per_second"] == 500
    assert submitted.json()["network_rx_bytes_per_second"] == 2_000
    assert submitted.json()["network_tx_bytes_per_second"] == 1_000
    assert machine["drives"] == second["drives"]


def test_reliability_event_metadata_is_deduplicated_and_queryable(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "reliability-machine"},
        ).json()
        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        payload = sample_payload("reliability-machine")
        payload["reliability_monitoring_enabled"] = True
        payload["reliability_events"] = [{
            "provider": "Microsoft-Windows-Kernel-Power",
            "event_id": 41,
            "record_id": 9001,
            "level": 1,
            "channel": "System",
            "occurred_at": datetime.now(timezone.utc).isoformat(),
        }]
        assert client.post("/api/v1/agent/metrics", json=payload, headers=headers).status_code == 201
        payload["captured_at"] = (datetime.now(timezone.utc) + timedelta(seconds=1)).isoformat()
        assert client.post("/api/v1/agent/metrics", json=payload, headers=headers).status_code == 201
        events = client.get(
            f"/api/v1/machines/{credentials['machine_id']}/reliability-events?hours=24"
        )
        machine = client.get("/api/v1/machines").json()[0]
        client.post("/api/v1/auth/logout")
        assert client.post(
            "/api/v1/auth/register",
            json={
                "username": "different-owner",
                "display_name": "Different Owner",
                "password": "different-owner-password",
            },
        ).status_code == 201
        private_events = client.get(
            f"/api/v1/machines/{credentials['machine_id']}/reliability-events?hours=24"
        )

    assert events.status_code == 200
    assert machine["reliability_monitoring_enabled"] is True
    assert private_events.status_code == 200
    assert private_events.json() == []
    assert len(events.json()) == 1
    assert events.json()[0]["event_id"] == 41
    assert set(events.json()[0]) == {
        "id", "machine_id", "hostname", "provider", "event_id", "record_id",
        "level", "channel", "occurred_at", "received_at",
    }


def test_personal_baseline_uses_owned_history_and_requires_enough_samples(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "baseline-machine"},
        ).json()
        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        started = datetime.now(timezone.utc) - timedelta(minutes=20)
        for index in range(20):
            payload = sample_payload("baseline-machine")
            payload["captured_at"] = (started + timedelta(minutes=index)).isoformat()
            payload["cpu_percent"] = 10 + index
            payload["ram_percent"] = 50
            assert client.post("/api/v1/agent/metrics", json=payload, headers=headers).status_code == 201

        baseline = client.get(
            f"/api/v1/machines/{credentials['machine_id']}/baseline?hours=24"
        )
        client.post("/api/v1/auth/logout")
        assert client.post(
            "/api/v1/auth/register",
            json={
                "username": "baseline-other-owner",
                "display_name": "Baseline Other Owner",
                "password": "baseline-other-password",
            },
        ).status_code == 201
        private_baseline = client.get(
            f"/api/v1/machines/{credentials['machine_id']}/baseline?hours=24"
        )

    assert baseline.status_code == 200
    assert baseline.json()["ready"] is True
    assert baseline.json()["sample_count"] == 20
    assert baseline.json()["cpu_percent"] == {"average": 19.5, "median": 19.5, "p90": 28.0}
    assert baseline.json()["ram_percent"] == {"average": 50.0, "median": 50.0, "p90": 50.0}
    assert private_baseline.status_code == 200
    assert private_baseline.json()["ready"] is False
    assert private_baseline.json()["sample_count"] == 0


def test_daily_summary_translates_owned_24_hour_history(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "recap-machine"},
        ).json()
        empty_credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "empty-recap-machine"},
        ).json()
        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        started = datetime.now(timezone.utc) - timedelta(minutes=1)
        for index, (cpu, ram, disk) in enumerate(((20, 50, 20), (40, 70, 50), (60, 94, 91))):
            payload = sample_payload("recap-machine")
            payload["captured_at"] = (started + timedelta(seconds=index * 30)).isoformat()
            payload["cpu_percent"] = cpu
            payload["ram_percent"] = ram
            payload["disk_percent"] = disk
            assert client.post("/api/v1/agent/metrics", json=payload, headers=headers).status_code == 201

        recap = client.get(
            f"/api/v1/machines/{credentials['machine_id']}/daily-summary"
        )
        empty_recap = client.get(
            f"/api/v1/machines/{empty_credentials['machine_id']}/daily-summary"
        )
        client.post("/api/v1/auth/logout")
        assert client.post(
            "/api/v1/auth/register",
            json={
                "username": "recap-other-owner",
                "display_name": "Recap Other Owner",
                "password": "recap-other-password",
            },
        ).status_code == 201
        private_recap = client.get(
            f"/api/v1/machines/{credentials['machine_id']}/daily-summary"
        )

    assert recap.status_code == 200
    assert recap.json()["sample_count"] == 3
    assert recap.json()["average_cpu_percent"] == 40.0
    assert recap.json()["peak_cpu_percent"] == 60.0
    assert recap.json()["average_ram_percent"] == 71.3
    assert recap.json()["peak_ram_percent"] == 94.0
    assert recap.json()["peak_disk_percent"] == 91.0
    assert recap.json()["status"] == "review"
    assert recap.json()["headline"] == "Memory and storage reached a high point"
    assert recap.json()["active_alerts"] == 0
    assert recap.json()["reliability_events"] == 0
    assert empty_recap.status_code == 200
    assert empty_recap.json()["status"] == "no_data"
    assert empty_recap.json()["sample_count"] == 0
    assert private_recap.status_code == 404


def test_report_preview_can_cover_seven_days(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        credentials = client.post("/api/v1/agent/register", json={"hostname": "week-machine"}).json()
        headers = {"X-Machine-ID": credentials["machine_id"], "X-Agent-Key": credentials["agent_key"]}
        now = datetime.now(timezone.utc)
        for captured_at, cpu in ((now - timedelta(days=3), 80), (now - timedelta(minutes=1), 20)):
            payload = sample_payload("week-machine")
            payload["captured_at"] = captured_at.isoformat()
            payload["cpu_percent"] = cpu
            assert client.post("/api/v1/agent/metrics", json=payload, headers=headers).status_code == 201

        url = f"/api/v1/machines/{credentials['machine_id']}/daily-summary"
        day = client.get(url)
        week = client.get(url, params={"hours": 168})
        invalid = client.get(url, params={"hours": 48})

    assert day.json()["hours"] == 24
    assert day.json()["sample_count"] == 1
    assert week.status_code == 200
    assert week.json()["hours"] == 168
    assert week.json()["sample_count"] == 2
    assert week.json()["peak_cpu_percent"] == 80.0
    assert invalid.status_code in (400, 422)


def test_duplicate_hostname_registration_is_rejected(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        first = client.post("/api/v1/agent/register", json={"hostname": "same-host"})
        second = client.post("/api/v1/agent/register", json={"hostname": "same-host"})

    assert first.status_code == 201
    assert second.status_code == 409


def test_device_code_can_relink_same_owned_hostname_without_losing_history(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        original = client.post("/api/v1/agent/register", json={"hostname": "installer-migration"}).json()
        original_headers = {
            "X-Machine-ID": original["machine_id"],
            "X-Agent-Key": original["agent_key"],
        }
        assert client.post(
            "/api/v1/agent/metrics",
            json=sample_payload("installer-migration"),
            headers=original_headers,
        ).status_code == 201
        enrollment = client.post("/api/v1/agent/enrollment-tokens").json()
        assert client.post("/api/v1/auth/logout").status_code == 204

        relinked = client.post(
            "/api/v1/agent/register",
            json={"hostname": "installer-migration"},
            headers={"X-Agent-Enrollment-Token": enrollment["enrollment_token"]},
        )
        assert relinked.status_code == 201
        assert relinked.json()["machine_id"] == original["machine_id"]
        assert relinked.json()["agent_key"] != original["agent_key"]
        assert client.post(
            "/api/v1/agent/metrics",
            json=sample_payload("installer-migration"),
            headers=original_headers,
        ).status_code == 401

        next_payload = sample_payload("installer-migration")
        next_payload["captured_at"] = (datetime.now(timezone.utc) + timedelta(seconds=1)).isoformat()
        assert client.post(
            "/api/v1/agent/metrics",
            json=next_payload,
            headers={
                "X-Machine-ID": relinked.json()["machine_id"],
                "X-Agent-Key": relinked.json()["agent_key"],
            },
        ).status_code == 201
        assert client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "correct-horse-battery-staple"},
        ).status_code == 200
        history = client.get(
            f"/api/v1/machines/{original['machine_id']}/metrics?hours=1"
        )

    assert history.status_code == 200
    assert len(history.json()) == 2


def test_metric_validation_rejects_invalid_percentages(tmp_path: Path) -> None:
    payload = sample_payload()
    payload["cpu_percent"] = 125

    with build_client(tmp_path) as client:
        registration = client.post(
            "/api/v1/agent/register",
            json={"hostname": "test-machine"},
        ).json()
        response = client.post(
            "/api/v1/agent/metrics",
            json=payload,
            headers={
                "X-Machine-ID": registration["machine_id"],
                "X-Agent-Key": registration["agent_key"],
            },
        )

    assert response.status_code == 422


def test_machine_becomes_offline_after_last_seen_timeout(tmp_path: Path) -> None:
    database_path = tmp_path / "test.db"
    with build_client(tmp_path) as client:
        client.post("/api/v1/agent/register", json={"hostname": "old-machine"})
        with sqlite3.connect(database_path) as connection:
            connection.execute(
                "UPDATE machines SET last_seen_at = ? WHERE hostname = ?",
                ("2000-01-01T00:00:00+00:00", "old-machine"),
            )
            connection.commit()
        machines = client.get("/api/v1/machines")

    assert machines.status_code == 200
    assert machines.json()[0]["status"] == "offline"


def test_monitoring_coverage_reports_collection_gaps(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "coverage-machine"},
        ).json()
        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        now = datetime.now(timezone.utc)
        for seconds_ago in (120, 90, 0):
            payload = sample_payload("coverage-machine")
            payload["captured_at"] = (now - timedelta(seconds=seconds_ago)).isoformat()
            assert client.post("/api/v1/agent/metrics", json=payload, headers=headers).status_code == 201

        coverage = client.get(
            f"/api/v1/machines/{credentials['machine_id']}/coverage?hours=1"
        )

    assert coverage.status_code == 200
    assert coverage.json()["received_samples"] == 3
    assert coverage.json()["expected_samples"] == 5
    assert coverage.json()["coverage_percent"] == 60.0
    assert coverage.json()["status"] == "partial"
    assert 89 <= coverage.json()["largest_gap_seconds"] <= 91
    assert coverage.json()["first_sample_at"] is not None
    assert coverage.json()["latest_sample_at"] is not None


def test_sustained_cpu_alert_can_be_acknowledged_and_resolved(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "alert-machine"},
        ).json()
        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        now = datetime.now(timezone.utc)
        for seconds_ago in (130, 60, 0):
            payload = sample_payload("alert-machine")
            payload["captured_at"] = (now - timedelta(seconds=seconds_ago)).isoformat()
            payload["cpu_percent"] = 95
            payload["top_processes"] = [{
                "pid": 4242,
                "name": "example-workload.exe",
                "cpu_percent": 72.5,
                "memory_percent": 12.0,
                "memory_bytes": 960_000_000,
            }]
            response = client.post("/api/v1/agent/metrics", json=payload, headers=headers)
            assert response.status_code == 201

        active = client.get("/api/v1/alerts").json()
        assert len(active) == 1
        assert active[0]["status"] == "active"
        filtered = client.get(
            f"/api/v1/alerts?status=active&severity=critical&machine_id={credentials['machine_id']}"
        )
        assert filtered.status_code == 200
        assert [alert["id"] for alert in filtered.json()] == [active[0]["id"]]
        assert client.get("/api/v1/alerts?status=resolved").json() == []
        assert client.get("/api/v1/alerts?status=invalid").status_code == 422

        acknowledged = client.post(f"/api/v1/alerts/{active[0]['id']}/acknowledge")
        assert acknowledged.status_code == 200
        assert acknowledged.json()["status"] == "acknowledged"

        normal = sample_payload("alert-machine")
        normal["captured_at"] = (now + timedelta(seconds=30)).isoformat()
        normal["cpu_percent"] = 20
        client.post("/api/v1/agent/metrics", json=normal, headers=headers)
        resolved = client.get("/api/v1/alerts").json()
        assert resolved[0]["status"] == "resolved"
        assert client.get("/api/v1/alerts?status=active").json() == []
        assert client.get("/api/v1/alerts?status=resolved&limit=1").json()[0]["id"] == active[0]["id"]
        context = client.get(f"/api/v1/alerts/{active[0]['id']}/context")
        assert context.status_code == 200
        assert context.json()["alert"]["status"] == "resolved"
        assert len(context.json()["samples"]) == 4
        assert any(
            sample["top_processes"]
            and sample["top_processes"][0]["name"] == "example-workload.exe"
            for sample in context.json()["samples"]
        )
        assert context.json()["window_start"] < context.json()["alert"]["opened_at"]
        assert context.json()["window_end"] > context.json()["alert"]["opened_at"]

        client.post("/api/v1/auth/logout")
        assert client.post(
            "/api/v1/auth/register",
            json={
                "username": "context-other-owner",
                "display_name": "Context Other Owner",
                "password": "context-other-password",
            },
        ).status_code == 201
        assert client.get(f"/api/v1/alerts/{active[0]['id']}/context").status_code == 404


def test_default_rules_cover_core_health_metrics_and_validate_thresholds(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        rules = client.get("/api/v1/alert-rules")
        invalid = client.put(
            "/api/v1/alert-rules/2",
            json={
                "threshold": 101,
                "minimum_duration_seconds": 120,
                "severity": "critical",
                "enabled": True,
            },
        )

    assert rules.status_code == 200
    assert {rule["metric"] for rule in rules.json()} == {
        "cpu_percent",
        "ram_percent",
        "disk_percent",
        "agent_offline_seconds",
        "disk_activity_mib_per_second",
        "network_activity_mib_per_second",
    }
    assert invalid.status_code == 422


def test_notification_preferences_are_saved_per_user(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        defaults = client.get("/api/v1/me/notification-preferences")
        updated = client.put(
            "/api/v1/me/notification-preferences",
            json={
                "browser_notifications_enabled": True,
                "notify_critical": True,
                "notify_warning": True,
            },
        )
        assert client.post(
            "/api/v1/users",
            json={
                "username": "notification-user",
                "display_name": "Notification User",
                "password": "notification-password-123",
                "role": "viewer",
            },
        ).status_code == 201
        assert client.post("/api/v1/auth/logout").status_code == 204
        assert client.post(
            "/api/v1/auth/login",
            json={"username": "notification-user", "password": "notification-password-123"},
        ).status_code == 200
        other_user = client.get("/api/v1/me/notification-preferences")

    assert defaults.status_code == 200
    assert defaults.json()["browser_notifications_enabled"] is False
    assert defaults.json()["notify_critical"] is True
    assert defaults.json()["notify_warning"] is False
    assert updated.status_code == 200
    assert updated.json()["browser_notifications_enabled"] is True
    assert updated.json()["notify_warning"] is True
    assert other_user.status_code == 200
    assert other_user.json()["browser_notifications_enabled"] is False
    assert other_user.json()["notify_warning"] is False


def test_sustained_memory_alert_opens_and_resolves(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "memory-alert-machine"},
        ).json()
        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        now = datetime.now(timezone.utc)
        for seconds_ago in (130, 60, 0):
            payload = sample_payload("memory-alert-machine")
            payload["captured_at"] = (now - timedelta(seconds=seconds_ago)).isoformat()
            payload["ram_percent"] = 95
            assert client.post("/api/v1/agent/metrics", json=payload, headers=headers).status_code == 201

        active = client.get("/api/v1/alerts").json()
        assert len(active) == 1
        assert active[0]["metric"] == "ram_percent"
        assert active[0]["status"] == "active"

        normal = sample_payload("memory-alert-machine")
        normal["captured_at"] = (now + timedelta(seconds=30)).isoformat()
        assert client.post("/api/v1/agent/metrics", json=normal, headers=headers).status_code == 201
        resolved = client.get("/api/v1/alerts").json()
        assert resolved[0]["status"] == "resolved"


def test_offline_alert_opens_and_recovers_after_new_sample(tmp_path: Path) -> None:
    database_path = tmp_path / "test.db"
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "offline-alert-machine"},
        ).json()
        with sqlite3.connect(database_path) as connection:
            connection.execute(
                "UPDATE machines SET last_seen_at = ? WHERE identifier = ?",
                (
                    (datetime.now(timezone.utc) - timedelta(seconds=120)).isoformat(),
                    credentials["machine_id"],
                ),
            )
            connection.commit()

        active = client.get("/api/v1/alerts").json()
        assert len(active) == 1
        assert active[0]["metric"] == "agent_offline_seconds"
        assert active[0]["status"] == "active"

        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        assert client.post(
            "/api/v1/agent/metrics",
            json=sample_payload("offline-alert-machine"),
            headers=headers,
        ).status_code == 201
        resolved = client.get("/api/v1/alerts").json()
        assert resolved[0]["status"] == "resolved"


def test_csv_and_pdf_reports_and_retention(tmp_path: Path) -> None:
    database_path = tmp_path / "test.db"
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "report-machine"},
        ).json()
        headers = {
            "X-Machine-ID": credentials["machine_id"],
            "X-Agent-Key": credentials["agent_key"],
        }
        response = client.post(
            "/api/v1/agent/metrics",
            json=sample_payload("report-machine"),
            headers=headers,
        )
        assert response.status_code == 201
        report = client.get(
            f"/api/v1/reports/performance.csv?machine_id={credentials['machine_id']}&hours=24"
        )
        assert report.status_code == 200
        assert "report-machine" in report.text
        assert report.headers["content-type"].startswith("text/csv")
        pdf_report = client.get(
            f"/api/v1/reports/performance.pdf?machine_id={credentials['machine_id']}&hours=24"
        )
        assert pdf_report.status_code == 200
        assert pdf_report.content.startswith(b"%PDF-")
        assert pdf_report.headers["content-type"] == "application/pdf"
        assert "syswatch-performance-24h.pdf" in pdf_report.headers["content-disposition"]

    with sqlite3.connect(database_path) as connection:
        connection.execute(
            "UPDATE metric_samples SET captured_at = ?",
            ("2000-01-01T00:00:00+00:00",),
        )
        connection.commit()

    assert prune_old_metric_samples(database_path, retention_days=7) == 1


def test_admin_can_create_verified_backup_and_run_retention(tmp_path: Path) -> None:
    backup_directory = tmp_path / "backups"
    with build_client(tmp_path) as client:
        credentials = client.post(
            "/api/v1/agent/register",
            json={"hostname": "maintenance-machine"},
        ).json()
        old_time = datetime.now(timezone.utc) - timedelta(days=8)
        payload = sample_payload("maintenance-machine")
        payload["captured_at"] = old_time.isoformat()
        payload["reliability_monitoring_enabled"] = True
        payload["reliability_events"] = [{
            "provider": "Maintenance-Test",
            "event_id": 41,
            "record_id": 8801,
            "level": 1,
            "channel": "System",
            "occurred_at": old_time.isoformat(),
        }]
        assert client.post(
            "/api/v1/agent/metrics",
            json=payload,
            headers={
                "X-Machine-ID": credentials["machine_id"],
                "X-Agent-Key": credentials["agent_key"],
            },
        ).status_code == 201

        status_response = client.get("/api/v1/admin/maintenance")
        assert status_response.status_code == 200
        assert status_response.json()["backend"] == "sqlite"
        assert status_response.json()["retention_days"] == 7
        assert status_response.json()["expired_metric_samples"] == 1
        assert status_response.json()["expired_reliability_events"] == 1
        assert status_response.json()["backup_supported"] is True
        readiness = client.get("/api/v1/admin/public-readiness")
        assert readiness.status_code == 200
        assert readiness.json()["ready"] is False
        assert any(check["key"] == "email_delivery" and check["passed"] is False for check in readiness.json()["checks"])

        backup = client.post("/api/v1/admin/backups")
        assert backup.status_code == 201
        backup_path = backup_directory / backup.json()["filename"]
        assert backup_path.is_file()
        with sqlite3.connect(backup_path) as connection:
            assert connection.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        downloaded = client.get(f"/api/v1/admin/backups/{backup.json()['filename']}")
        assert downloaded.status_code == 200
        assert downloaded.content.startswith(b"SQLite format 3")
        assert client.post(
            "/api/v1/admin/retention/run",
            json={"confirmation": "WRONG"},
        ).status_code == 422
        cleanup = client.post(
            "/api/v1/admin/retention/run",
            json={"confirmation": "PRUNE"},
        )
        assert cleanup.status_code == 200
        assert cleanup.json() == {
            "metric_samples_deleted": 1,
            "reliability_events_deleted": 1,
        }
        refreshed = client.get("/api/v1/admin/maintenance").json()
        assert refreshed["expired_metric_samples"] == 0
        assert refreshed["expired_reliability_events"] == 0
        actions = [entry["action"] for entry in client.get("/api/v1/admin/audit-logs").json()]
        assert "maintenance.backup_created" in actions
        assert "maintenance.retention_run" in actions

        client.post("/api/v1/auth/logout")
        assert client.post(
            "/api/v1/auth/register",
            json={
                "username": "maintenance-user",
                "display_name": "Maintenance User",
                "password": "maintenance-password",
            },
        ).status_code == 201
        assert client.get("/api/v1/admin/maintenance").status_code == 403
        assert client.get("/api/v1/admin/public-readiness").status_code == 403
        assert client.post("/api/v1/admin/backups").status_code == 403


def test_security_headers_are_present(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert "default-src 'self'" in response.headers["content-security-policy"]

    with build_client(tmp_path, authenticated=False) as client:
        auth_status = client.get("/api/v1/auth/status")
    assert auth_status.headers["cache-control"] == "no-store"


def test_dashboard_api_requires_login_and_user_cannot_manage_platform(tmp_path: Path) -> None:
    with build_client(tmp_path, authenticated=False) as client:
        assert client.get("/api/v1/machines").status_code == 401
        setup = client.post(
            "/api/v1/auth/setup",
            json={
                "username": "admin",
                "display_name": "Administrator",
                "password": "correct-horse-battery-staple",
                "role": "admin",
            },
        )
        assert setup.status_code == 201
        created = client.post(
            "/api/v1/users",
            json={
                "username": "viewer",
                "display_name": "Read Only User",
                "password": "viewer-password-123",
                "role": "viewer",
            },
        )
        assert created.status_code == 201
        assert client.post("/api/v1/auth/logout").status_code == 204
        login = client.post(
            "/api/v1/auth/login",
            json={"username": "viewer", "password": "viewer-password-123"},
        )
        assert login.status_code == 200
        assert client.get("/api/v1/machines").status_code == 200
        assert client.put(
            "/api/v1/alert-rules/1",
            json={
                "threshold": 80,
                "minimum_duration_seconds": 60,
                "severity": "warning",
                "enabled": True,
            },
        ).status_code == 403
        assert client.post(
            "/api/v1/users",
            json={
                "username": "blocked",
                "display_name": "Blocked User",
                "password": "blocked-password-123",
                "role": "viewer",
            },
        ).status_code == 403
        assert client.get("/api/v1/admin/overview").status_code == 403
        assert client.get("/api/v1/admin/audit-logs").status_code == 403
        registered = client.post(
            "/api/v1/agent/register",
            json={"hostname": "viewer-machine"},
        )
        assert registered.status_code == 201
        assert client.get("/api/v1/machines").json()[0]["hostname"] == "viewer-machine"


def test_usernames_with_spaces_or_symbols_are_rejected(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        for bad_name in ("bad name!", "lab pc", "<script>"):
            response = client.post(
                "/api/v1/users",
                json={"username": bad_name, "display_name": "Bad Name", "password": "long-enough-password", "role": "viewer"},
            )
            assert response.status_code == 422, bad_name
            assert "letters, numbers" in response.json()["detail"]
        accepted = client.post(
            "/api/v1/users",
            json={"username": "lab.admin_2-b", "display_name": "Lab Admin", "password": "long-enough-password", "role": "viewer"},
        )
        assert accepted.status_code == 201


def test_platform_admin_overview_user_management_and_audit_log(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        overview = client.get("/api/v1/admin/overview")
        assert overview.status_code == 200
        assert overview.json() == {
            "total_users": 1,
            "active_users": 1,
            "total_devices": 0,
            "online_devices": 0,
            "metric_samples": 0,
            "health_checks": 0,
        }

        created = client.post(
            "/api/v1/users",
            json={
                "username": "managed-user",
                "display_name": "Managed User",
                "password": "managed-password-123",
                "role": "viewer",
            },
        )
        assert created.status_code == 201
        managed_id = created.json()["id"]
        users = client.get("/api/v1/users")
        assert users.status_code == 200
        assert next(user for user in users.json() if user["id"] == managed_id)["device_count"] == 0

        with TestClient(main_module.app) as managed_client:
            assert managed_client.post(
                "/api/v1/auth/login",
                json={"username": "managed-user", "password": "managed-password-123"},
            ).status_code == 200
            assert managed_client.get("/api/v1/auth/status").json()["authenticated"] is True

            suspended = client.patch(
                f"/api/v1/users/{managed_id}/active",
                json={"is_active": False},
            )
            assert suspended.status_code == 200
            assert suspended.json()["is_active"] is False
            assert managed_client.get("/api/v1/auth/status").json()["authenticated"] is False

            suspended_overview = client.get("/api/v1/admin/overview").json()
            assert suspended_overview["active_users"] == 1

            reactivated = client.patch(
                f"/api/v1/users/{managed_id}/active",
                json={"is_active": True},
            )
            assert reactivated.status_code == 200
            assert managed_client.post(
                "/api/v1/auth/login",
                json={"username": "managed-user", "password": "managed-password-123"},
            ).status_code == 200

        logs = client.get("/api/v1/admin/audit-logs?limit=20")
        assert logs.status_code == 200
        actions = [entry["action"] for entry in logs.json()]
        assert "platform.initialized" in actions
        assert "user.created" in actions
        assert "user.suspended" in actions
        assert "user.reactivated" in actions
        assert all("password" not in (entry["details"] or "").lower() for entry in logs.json())

        refreshed = client.get("/api/v1/admin/overview").json()
        assert refreshed["total_users"] == 2
        assert refreshed["active_users"] == 2


def test_public_users_only_see_their_owned_devices(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        assert client.post("/api/v1/auth/logout").status_code == 204
        alice = client.post(
            "/api/v1/auth/register",
            json={
                "username": "alice",
                "display_name": "Alice Owner",
                "password": "alice-password-123",
            },
        )
        assert alice.status_code == 201
        assert alice.json()["role"] == "viewer"

        enrollment = client.post("/api/v1/agent/enrollment-tokens")
        assert enrollment.status_code == 201
        alice_request_id = enrollment.json()["request_id"]
        assert client.post("/api/v1/auth/logout").status_code == 204
        registered = client.post(
            "/api/v1/agent/register",
            json={"hostname": "shared-hostname"},
            headers={"X-Agent-Enrollment-Token": enrollment.json()["enrollment_token"]},
        )
        assert registered.status_code == 201
        machine_id = registered.json()["machine_id"]
        submitted = client.post(
            "/api/v1/agent/metrics",
            json=sample_payload("shared-hostname"),
            headers={
                "X-Machine-ID": machine_id,
                "X-Agent-Key": registered.json()["agent_key"],
            },
        )
        assert submitted.status_code == 201

        bob = client.post(
            "/api/v1/auth/register",
            json={
                "username": "bob",
                "display_name": "Bob Owner",
                "password": "bob-password-123",
            },
        )
        assert bob.status_code == 201
        assert client.get(
            f"/api/v1/agent/enrollment-tokens/{alice_request_id}"
        ).status_code == 404
        assert client.get("/api/v1/machines").json() == []
        assert client.get(f"/api/v1/machines/{machine_id}/metrics?hours=1").json() == []
        assert client.get(
            f"/api/v1/machines/{machine_id}/coverage?hours=1"
        ).json()["status"] == "no_data"
        report = client.get(
            f"/api/v1/reports/performance.csv?machine_id={machine_id}&hours=24"
        )
        assert "shared-hostname" not in report.text
        pdf_report = client.get(
            f"/api/v1/reports/performance.pdf?machine_id={machine_id}&hours=24"
        )
        assert pdf_report.status_code == 200
        assert pdf_report.content.startswith(b"%PDF-")
        assert client.delete(f"/api/v1/machines/{machine_id}/agent-key").status_code == 404
        assert client.patch(
            f"/api/v1/machines/{machine_id}",
            json={"display_name": "Not Bob's computer"},
        ).status_code == 404
        assert client.delete(f"/api/v1/machines/{machine_id}").status_code == 404
        assert client.request(
            "DELETE",
            f"/api/v1/machines/{machine_id}/telemetry",
            json={"confirmation": "CLEAR"},
        ).status_code == 404

        bob_enrollment = client.post("/api/v1/agent/enrollment-tokens")
        assert bob_enrollment.status_code == 201


def test_health_check_history_is_private_to_each_user(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        client.post("/api/v1/auth/logout")
        assert client.post(
            "/api/v1/auth/register",
            json={
                "username": "health-owner",
                "display_name": "Health Owner",
                "password": "health-password-123",
            },
        ).status_code == 201
        saved = client.post(
            "/api/v1/health-checks",
            json={
                "score": 84,
                "latency_ms": 22.4,
                "responsiveness_score": 91,
                "compute_score": 76,
                "browser": "Test Browser",
                "logical_processors": 8,
                "device_memory_gb": 16,
            },
        )
        assert saved.status_code == 201
        assert client.get("/api/v1/health-checks").json()[0]["score"] == 84

        for score in (85, 86, 87):
            response = client.post(
                "/api/v1/health-checks",
                json={
                    "score": score,
                    "latency_ms": 20,
                    "responsiveness_score": 90,
                    "compute_score": 80,
                    "browser": "Test Browser",
                    "logical_processors": 8,
                    "device_memory_gb": 16,
                },
            )
            assert response.status_code == 201

        retained = client.get("/api/v1/health-checks").json()
        assert [run["score"] for run in retained] == [87, 86, 85, 84]

        # Saving through the API is rate-limited, so add the rest straight to the database.
        from app.database import HEALTH_CHECK_HISTORY_LIMIT, create_health_check_run
        user_id = client.get("/api/v1/auth/status").json()["user"]["id"]
        for _ in range(HEALTH_CHECK_HISTORY_LIMIT):
            create_health_check_run(main_module.settings.database_path, user_id, {
                "score": 70, "latency_ms": 20, "responsiveness_score": 90, "compute_score": 80,
                "browser": "Test Browser", "logical_processors": 8, "device_memory_gb": 16,
            })
        retained = client.get("/api/v1/health-checks").json()
        assert len(retained) == HEALTH_CHECK_HISTORY_LIMIT
        assert 87 not in [run["score"] for run in retained]  # oldest results are removed

        client.post("/api/v1/auth/logout")
        assert client.post(
            "/api/v1/auth/register",
            json={
                "username": "other-health-owner",
                "display_name": "Other Owner",
                "password": "other-password-123",
            },
        ).status_code == 201
        assert client.get("/api/v1/health-checks").json() == []


def test_user_can_update_profile_and_change_password(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        client.post("/api/v1/auth/logout")
        assert client.post(
            "/api/v1/auth/register",
            json={
                "username": "profile-user",
                "display_name": "Old Name",
                "password": "original-password-123",
            },
        ).status_code == 201
        profile = client.patch("/api/v1/me", json={"display_name": "New Name"})
        assert profile.status_code == 200
        assert profile.json()["display_name"] == "New Name"

        wrong = client.post(
            "/api/v1/auth/change-password",
            json={
                "current_password": "wrong-password",
                "new_password": "replacement-password-123",
            },
        )
        assert wrong.status_code == 401
        changed = client.post(
            "/api/v1/auth/change-password",
            json={
                "current_password": "original-password-123",
                "new_password": "replacement-password-123",
            },
        )
        assert changed.status_code == 204
        assert client.get("/api/v1/auth/status").json()["authenticated"] is False
        assert client.post(
            "/api/v1/auth/login",
            json={"username": "profile-user", "password": "original-password-123"},
        ).status_code == 401
        assert client.post(
            "/api/v1/auth/login",
            json={"username": "profile-user", "password": "replacement-password-123"},
        ).status_code == 200


def test_user_can_permanently_delete_account_and_owned_data(tmp_path: Path) -> None:
    database_path = tmp_path / "test.db"
    with build_client(tmp_path) as client:
        client.post("/api/v1/auth/logout")
        assert client.post(
            "/api/v1/auth/register",
            json={
                "username": "delete-user",
                "display_name": "Delete User",
                "password": "delete-password-123",
            },
        ).status_code == 201
        assert client.post(
            "/api/v1/health-checks",
            json={
                "score": 80,
                "latency_ms": 20,
                "responsiveness_score": 85,
                "compute_score": 75,
                "browser": "Test Browser",
                "logical_processors": 4,
                "device_memory_gb": 8,
            },
        ).status_code == 201
        device_link = client.post("/api/v1/agent/enrollment-tokens").json()
        registration = client.post(
            "/api/v1/agent/register",
            json={"hostname": "deleted-machine", "device_code": device_link["device_code"]},
        )
        assert registration.status_code == 201
        credentials = registration.json()
        assert client.post(
            "/api/v1/agent/metrics",
            json=sample_payload("deleted-machine"),
            headers={
                "X-Machine-ID": credentials["machine_id"],
                "X-Agent-Key": credentials["agent_key"],
            },
        ).status_code == 201

        wrong = client.request(
            "DELETE",
            "/api/v1/me",
            json={"current_password": "wrong-password", "confirmation": "DELETE"},
        )
        assert wrong.status_code == 401
        deleted = client.request(
            "DELETE",
            "/api/v1/me",
            json={"current_password": "delete-password-123", "confirmation": "DELETE"},
        )
        assert deleted.status_code == 204
        assert client.get("/api/v1/auth/status").json()["authenticated"] is False
        assert client.post(
            "/api/v1/auth/login",
            json={"username": "delete-user", "password": "delete-password-123"},
        ).status_code == 401

    with sqlite3.connect(database_path) as connection:
        assert connection.execute("SELECT COUNT(*) FROM users WHERE username = 'delete-user'").fetchone()[0] == 0
        assert connection.execute("SELECT COUNT(*) FROM machines WHERE hostname = 'deleted-machine'").fetchone()[0] == 0
        assert connection.execute("SELECT COUNT(*) FROM health_check_runs").fetchone()[0] == 0
        assert connection.execute("SELECT COUNT(*) FROM metric_samples").fetchone()[0] == 0
        audit = connection.execute(
            "SELECT actor_user_id, actor_username FROM audit_logs WHERE action = 'account.deleted'"
        ).fetchone()
        assert audit == (None, "delete-user")


def test_platform_admin_cannot_self_delete(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        response = client.request(
            "DELETE",
            "/api/v1/me",
            json={"current_password": "correct-horse-battery-staple", "confirmation": "DELETE"},
        )
        assert response.status_code == 403


def test_email_verification_and_password_reset_tokens_are_single_use(tmp_path: Path) -> None:
    database_path = tmp_path / "test.db"
    outbox_path = tmp_path / "email-outbox.log"
    with build_client(tmp_path) as client:
        client.post("/api/v1/auth/logout")
        registered = client.post(
            "/api/v1/auth/register",
            json={
                "username": "email-user",
                "display_name": "Email User",
                "password": "original-email-password",
                "email": "Email.User@Example.com",
            },
        )
        assert registered.status_code == 201
        assert registered.json()["email"] == "email.user@example.com"
        assert registered.json()["email_verified"] is False

        verification = client.post("/api/v1/auth/request-email-verification")
        assert verification.status_code == 200
        verification_record = json.loads(outbox_path.read_text(encoding="utf-8").splitlines()[-1])
        verification_token = re.search(
            r"verify_token=([^\s]+)", verification_record["message"]
        ).group(1)
        with sqlite3.connect(database_path) as connection:
            stored_hash = connection.execute(
                "SELECT token_hash FROM account_tokens WHERE purpose = 'verify_email'"
            ).fetchone()[0]
            assert stored_hash != verification_token

        verified = client.post(
            "/api/v1/auth/verify-email",
            json={"token": verification_token},
        )
        assert verified.status_code == 200
        assert client.post(
            "/api/v1/auth/verify-email",
            json={"token": verification_token},
        ).status_code == 400

        client.post("/api/v1/auth/logout")
        missing = client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "missing@example.com"},
        )
        existing = client.post(
            "/api/v1/auth/forgot-password",
            json={"email": "email.user@example.com"},
        )
        assert missing.status_code == existing.status_code == 202
        assert missing.json() == existing.json()
        reset_record = json.loads(outbox_path.read_text(encoding="utf-8").splitlines()[-1])
        reset_token = re.search(r"reset_token=([^\s]+)", reset_record["message"]).group(1)

        reset = client.post(
            "/api/v1/auth/reset-password",
            json={"token": reset_token, "new_password": "replacement-email-password"},
        )
        assert reset.status_code == 200
        assert client.post(
            "/api/v1/auth/reset-password",
            json={"token": reset_token, "new_password": "another-password-value"},
        ).status_code == 400
        assert client.post(
            "/api/v1/auth/login",
            json={"username": "email-user", "password": "original-email-password"},
        ).status_code == 401
        assert client.post(
            "/api/v1/auth/login",
            json={"username": "email-user", "password": "replacement-email-password"},
        ).status_code == 200


def test_existing_user_schema_gains_email_foundation_safely(tmp_path: Path) -> None:
    database_path = tmp_path / "legacy-users.db"
    with sqlite3.connect(database_path) as connection:
        connection.executescript(
            """
            CREATE TABLE users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL,
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );
            INSERT INTO users (
                username, display_name, password_hash, role, created_at
            ) VALUES (
                'legacy-admin', 'Legacy Administrator', 'hash', 'admin',
                '2026-01-01T00:00:00+00:00'
            );
            """
        )
    initialize_database(database_path)
    with sqlite3.connect(database_path) as connection:
        columns = {row[1] for row in connection.execute("PRAGMA table_info(users)")}
        assert {"email", "email_verified"}.issubset(columns)
        assert connection.execute(
            "SELECT email, email_verified FROM users WHERE username = 'legacy-admin'"
        ).fetchone() == (None, 0)
        assert connection.execute(
            "SELECT value FROM app_metadata WHERE key = 'schema_version'"
        ).fetchone()[0] == "sprint-26"


def test_admin_can_issue_single_use_enrollment_token_and_revoke_key(tmp_path: Path) -> None:
    database_path = tmp_path / "test.db"
    with build_client(tmp_path) as client:
        enrollment = client.post("/api/v1/agent/enrollment-tokens")
        assert enrollment.status_code == 201
        token = enrollment.json()["enrollment_token"]
        request_id = enrollment.json()["request_id"]
        assert enrollment.json()["device_code"] == token
        assert len(token.replace("-", "")) == 12
        assert client.get(
            f"/api/v1/agent/enrollment-tokens/{request_id}"
        ).json()["status"] == "pending"
        assert token not in database_path.read_bytes().decode("latin-1")

        assert client.post("/api/v1/auth/logout").status_code == 204
        registered = client.post(
            "/api/v1/agent/register",
            json={"hostname": "enrolled-machine"},
            headers={"X-Agent-Enrollment-Token": token},
        )
        assert registered.status_code == 201
        assert client.post(
            "/api/v1/agent/register",
            json={"hostname": "second-machine"},
            headers={"X-Agent-Enrollment-Token": token},
        ).status_code == 401

        assert client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "correct-horse-battery-staple"},
        ).status_code == 200
        assert client.get(
            f"/api/v1/agent/enrollment-tokens/{request_id}"
        ).json()["status"] == "connected"
        machine_id = registered.json()["machine_id"]
        assert client.delete(f"/api/v1/machines/{machine_id}/agent-key").status_code == 204
        rejected = client.post(
            "/api/v1/agent/metrics",
            json=sample_payload("enrolled-machine"),
            headers={
                "X-Machine-ID": machine_id,
                "X-Agent-Key": registered.json()["agent_key"],
            },
        )
        assert rejected.status_code == 401


def test_cloud_setup_token_protects_first_admin(tmp_path: Path) -> None:
    main_module.settings = Settings(
        host="127.0.0.1",
        port=8000,
        database_path=tmp_path / "cloud-setup.db",
        setup_token="deployment-secret-token",
    )
    payload = {
        "username": "cloud-admin",
        "display_name": "Cloud Administrator",
        "password": "cloud-password-123",
        "role": "admin",
    }
    with TestClient(main_module.app) as client:
        status_response = client.get("/api/v1/auth/status")
        assert status_response.json()["setup_token_required"] is True
        assert client.post(
            "/api/v1/auth/setup",
            json={**payload, "setup_token": "wrong-token"},
        ).status_code == 401
        accepted = client.post(
            "/api/v1/auth/setup",
            json={**payload, "setup_token": "deployment-secret-token"},
        )
        assert accepted.status_code == 201


def test_login_rate_limit_returns_retry_after(tmp_path: Path) -> None:
    with build_client(tmp_path) as client:
        responses = [
            client.post(
                "/api/v1/auth/login",
                json={"username": "admin", "password": "incorrect-password"},
            )
            for _ in range(6)
        ]

    assert [response.status_code for response in responses[:5]] == [401] * 5
    assert responses[5].status_code == 429
    assert int(responses[5].headers["retry-after"]) >= 1


def test_expired_security_records_are_pruned(tmp_path: Path) -> None:
    database_path = tmp_path / "security-cleanup.db"
    main_module.settings = Settings(
        host="127.0.0.1",
        port=8000,
        database_path=database_path,
    )
    with AdminTestClient(main_module.app) as client:
        client.post("/api/v1/agent/enrollment-tokens")

    with sqlite3.connect(database_path) as connection:
        connection.execute(
            "UPDATE user_sessions SET expires_at = '2000-01-01T00:00:00+00:00'"
        )
        connection.execute(
            "UPDATE agent_enrollment_tokens SET expires_at = '2000-01-01T00:00:00+00:00'"
        )
        connection.commit()

    prune_expired_security_records(database_path)

    with sqlite3.connect(database_path) as connection:
        assert connection.execute("SELECT COUNT(*) FROM user_sessions").fetchone()[0] == 0
        assert (
            connection.execute("SELECT COUNT(*) FROM agent_enrollment_tokens").fetchone()[0]
            == 0
        )


def test_admin_password_reset_invalidates_existing_sessions(tmp_path: Path) -> None:
    database_path = tmp_path / "password-reset.db"
    main_module.settings = Settings(
        host="127.0.0.1",
        port=8000,
        database_path=database_path,
    )
    with AdminTestClient(main_module.app) as client:
        assert client.get("/api/v1/auth/status").json()["authenticated"] is True

        changed = reset_admin_password(
            database_path,
            "admin",
            hash_password("replacement-password"),
        )
        status_after_reset = client.get("/api/v1/auth/status")
        old_login = client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "correct-horse-battery-staple"},
        )
        new_login = client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "replacement-password"},
        )

    assert changed is True
    assert status_after_reset.json()["authenticated"] is False
    assert old_login.status_code == 401
    assert new_login.status_code == 200


def test_postgres_schema_and_placeholder_translation() -> None:
    assert "AUTOINCREMENT" not in POSTGRES_SCHEMA
    assert "BIGSERIAL PRIMARY KEY" in POSTGRES_SCHEMA
    assert "machine_id BIGINT" in POSTGRES_SCHEMA
    assert "COLLATE NOCASE" not in POSTGRES_SCHEMA
    translated = _postgres_sql(
        "SELECT * FROM machines WHERE identifier = ? ORDER BY hostname COLLATE NOCASE"
    )
    assert translated == "SELECT * FROM machines WHERE identifier = %s ORDER BY hostname"


def test_legacy_machine_schema_migrates_to_owner_scoping(tmp_path: Path) -> None:
    database_path = tmp_path / "legacy.db"
    with sqlite3.connect(database_path) as connection:
        connection.executescript(
            """
            CREATE TABLE users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL,
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );
            CREATE TABLE machines (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                hostname TEXT NOT NULL UNIQUE,
                display_name TEXT,
                identifier TEXT,
                agent_key_hash TEXT,
                created_at TEXT NOT NULL,
                last_seen_at TEXT NOT NULL
            );
            INSERT INTO users (username, display_name, password_hash, role, created_at)
            VALUES ('admin', 'Administrator', 'hash', 'admin', '2026-01-01T00:00:00+00:00');
            INSERT INTO machines (
                hostname, display_name, identifier, agent_key_hash, created_at, last_seen_at
            ) VALUES (
                'COMMON-PC', 'Legacy PC', 'legacy-id', 'key-hash',
                '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00'
            );
            """
        )

    initialize_database(database_path)

    with sqlite3.connect(database_path) as connection:
        owner_id = connection.execute(
            "SELECT owner_user_id FROM machines WHERE identifier = 'legacy-id'"
        ).fetchone()[0]
        machine_schema = connection.execute(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'machines'"
        ).fetchone()[0]

    assert owner_id == 1
    assert "hostname TEXT NOT NULL UNIQUE" not in machine_schema
