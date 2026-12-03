import sqlite3
from datetime import datetime, timedelta, timezone

from app.database import create_user, initialize_database, insert_metric_sample, register_machine


def _sample(moment: datetime, cpu: float) -> dict:
    return {
        "captured_at": moment.isoformat(),
        "cpu_percent": cpu,
        "ram_used_bytes": 4 * 1024**3,
        "ram_total_bytes": 16 * 1024**3,
        "ram_percent": 25.0,
        "disk_used_bytes": 100 * 1024**3,
        "disk_total_bytes": 500 * 1024**3,
        "disk_percent": 20.0,
        "disk_read_bytes": 0,
        "disk_write_bytes": 0,
        "network_rx_bytes": 0,
        "network_tx_bytes": 0,
        "uptime_seconds": 3600,
        "os_name": "Windows",
        "os_version": "11",
        "agent_version": "0.23.0",
    }


def _setup(tmp_path):
    database = tmp_path / "alerts.db"
    initialize_database(database)
    user = create_user(database, username="owner", display_name="Owner", password_hash="x", role="viewer")
    machine = register_machine(
        database, hostname="PC", display_name=None, identifier="pc-1", agent_key_hash="h", owner_user_id=user["id"]
    )
    return database, machine["id"]


def _cpu_alerts(database):
    connection = sqlite3.connect(database)
    return connection.execute(
        "SELECT status, peak_value FROM alerts WHERE alert_rule_id = 1"
    ).fetchall()


def test_sustained_cpu_alert_opens_after_long_normal_history(tmp_path):
    database, machine_id = _setup(tmp_path)
    start = datetime.now(timezone.utc) - timedelta(hours=2)
    for index in range(200):
        insert_metric_sample(database, machine_id, _sample(start + timedelta(seconds=30 * index), 20.0))

    high_start = start + timedelta(seconds=30 * 200)
    for index, cpu in enumerate([95.0, 97.0, 99.0, 96.0]):  # 90 seconds high: below the 120s rule.
        insert_metric_sample(database, machine_id, _sample(high_start + timedelta(seconds=30 * index), cpu))
    assert _cpu_alerts(database) == []

    insert_metric_sample(database, machine_id, _sample(high_start + timedelta(seconds=120), 94.0))
    assert _cpu_alerts(database) == [("active", 99.0)]


def test_one_normal_reading_restarts_the_sustained_window(tmp_path):
    database, machine_id = _setup(tmp_path)
    start = datetime.now(timezone.utc) - timedelta(hours=1)
    readings = [95.0, 95.0, 95.0, 40.0, 95.0, 95.0, 95.0, 95.0]  # Dip at 90s resets the count.
    for index, cpu in enumerate(readings):
        insert_metric_sample(database, machine_id, _sample(start + timedelta(seconds=30 * index), cpu))

    assert _cpu_alerts(database) == []
