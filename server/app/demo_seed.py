"""Seed a separate demo database with realistic SysWatch data for presentations.

The demo never touches the real database: it writes to ``./data/demo.db`` by
default. It creates one Platform Administrator, three Windows computers with
seven days of history, past and active alerts, reliability events, and saved
browser health checks. With ``--live`` it keeps the online computers reporting
a fresh sample every 30 seconds so the dashboard stays "online" during a demo.

Usage (from the ``server`` folder):

    python -m app.demo_seed --reset            # build ./data/demo.db
    python -m app.demo_seed --reset --live     # build it, then keep it live
"""

from __future__ import annotations

import argparse
import json
import math
import random
import time
import uuid
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from .database import _connect, create_user, initialize_database, insert_metric_sample
from .security import hash_password, hash_token, new_token

DEMO_USERNAME = "demo"
DEMO_PASSWORD = "syswatch-demo-2026"  # Demo-only credential for the throwaway demo database.
AGENT_VERSION = "0.24.1"
GIB = 1024**3
MIB = 1024**2


# Each profile describes how one fake computer behaves.
MACHINES: list[dict[str, Any]] = [
    {
        "hostname": "LAB-PC-01",
        "display_name": "Lab PC 01 (Front desk)",
        "ram_total": 16 * GIB,
        "disk_total": 476 * GIB,
        "disk_percent": 58.0,
        "cpu_base": 18.0,
        "ram_base": 52.0,
        "os_version": "11 Pro 24H2 (26100)",
        "online": True,
        "processes": ["chrome.exe", "Code.exe", "Teams.exe", "explorer.exe", "OneDrive.exe"],
    },
    {
        "hostname": "LAB-PC-02",
        "display_name": "Lab PC 02 (Design station)",
        "ram_total": 8 * GIB,
        "disk_total": 238 * GIB,
        "disk_percent": 91.5,  # Keeps the "drive space low" warning active.
        "cpu_base": 34.0,
        "ram_base": 71.0,
        "os_version": "11 Home 23H2 (22631)",
        "online": True,
        "processes": ["Photoshop.exe", "chrome.exe", "MsMpEng.exe", "Spotify.exe", "explorer.exe"],
    },
    {
        "hostname": "LIBRARY-PC-03",
        "display_name": "Library PC 03",
        "ram_total": 8 * GIB,
        "disk_total": 238 * GIB,
        "disk_percent": 44.0,
        "cpu_base": 9.0,
        "ram_base": 41.0,
        "os_version": "10 Pro 22H2 (19045)",
        "online": False,  # Stopped reporting 3 hours ago -> offline alert.
        "processes": ["msedge.exe", "explorer.exe", "SearchHost.exe", "svchost.exe", "WINWORD.EXE"],
    },
]


def _iso(moment: datetime) -> str:
    return moment.isoformat()


def _clamp(value: float, low: float = 0.5, high: float = 99.5) -> float:
    return round(max(low, min(high, value)), 1)


def _daily_wave(moment: datetime) -> float:
    """0..1 curve that peaks in the afternoon, like a real office computer."""
    hour = moment.hour + moment.minute / 60
    return max(0.0, math.sin((hour - 7) / 12 * math.pi))


def _processes(profile: dict[str, Any], cpu: float, ram_used: int, spike: bool) -> list[dict[str, Any]]:
    names = list(profile["processes"])
    if spike:
        names = ["MsMpEng.exe", *[name for name in names if name != "MsMpEng.exe"]][:5]
    shares = [0.45, 0.2, 0.12, 0.08, 0.05]
    memory_shares = [0.22, 0.14, 0.09, 0.05, 0.03]
    return [
        {
            "pid": 1000 + index * 431,
            "name": name,
            "cpu_percent": round(min(100.0, cpu * share), 1),
            "memory_percent": round(memory_share * 100 * ram_used / profile["ram_total"], 1),
            "memory_bytes": int(ram_used * memory_share),
        }
        for index, (name, share, memory_share) in enumerate(zip(names, shares, memory_shares))
    ]


def _sample(
    profile: dict[str, Any],
    moment: datetime,
    previous: dict[str, Any] | None,
    rng: random.Random,
    *,
    cpu_override: float | None = None,
    ram_override: float | None = None,
) -> dict[str, Any]:
    wave = _daily_wave(moment)
    cpu = cpu_override if cpu_override is not None else _clamp(
        profile["cpu_base"] + wave * 22 + rng.gauss(0, 6)
    )
    ram = ram_override if ram_override is not None else _clamp(
        profile["ram_base"] + wave * 12 + rng.gauss(0, 2.5), high=89.0
    )
    # Smooth toward the previous reading so charts look like real telemetry, not static.
    if previous is not None:
        if cpu_override is None and previous["cpu_percent"] <= 90:
            cpu = _clamp(previous["cpu_percent"] * 0.7 + cpu * 0.3)
        if ram_override is None and previous["ram_percent"] <= 89:
            ram = _clamp(previous["ram_percent"] * 0.85 + ram * 0.15, high=89.0)
    ram_used = int(profile["ram_total"] * ram / 100)
    disk_used = int(profile["disk_total"] * profile["disk_percent"] / 100)

    disk_read_rate = max(0.0, (0.4 + wave * 3 + rng.expovariate(1.5)) * MIB)
    disk_write_rate = max(0.0, (0.3 + wave * 2 + rng.expovariate(2)) * MIB)
    net_rx_rate = max(0.0, (0.05 + wave * 1.8 + rng.expovariate(3)) * MIB)
    net_tx_rate = max(0.0, (0.02 + wave * 0.4 + rng.expovariate(8)) * MIB)

    if previous is None:
        elapsed = 0.0
        counters = {"disk_read": 40 * GIB, "disk_write": 25 * GIB, "net_rx": 12 * GIB, "net_tx": 3 * GIB}
        uptime = 2 * 86400
    else:
        elapsed = (moment - datetime.fromisoformat(previous["captured_at"])).total_seconds()
        counters = {
            "disk_read": previous["disk_read_bytes"] + int(disk_read_rate * elapsed),
            "disk_write": previous["disk_write_bytes"] + int(disk_write_rate * elapsed),
            "net_rx": previous["network_rx_bytes"] + int(net_rx_rate * elapsed),
            "net_tx": previous["network_tx_bytes"] + int(net_tx_rate * elapsed),
        }
        uptime = previous["uptime_seconds"] + int(elapsed)

    spike = cpu_override is not None and cpu_override > 90
    return {
        "captured_at": _iso(moment),
        "cpu_percent": cpu,
        "ram_used_bytes": ram_used,
        "ram_total_bytes": profile["ram_total"],
        "ram_percent": ram,
        "disk_used_bytes": disk_used,
        "disk_total_bytes": profile["disk_total"],
        "disk_percent": profile["disk_percent"],
        "disk_read_bytes": counters["disk_read"],
        "disk_write_bytes": counters["disk_write"],
        "disk_read_bytes_per_second": round(disk_read_rate, 2) if previous else 0.0,
        "disk_write_bytes_per_second": round(disk_write_rate, 2) if previous else 0.0,
        "network_rx_bytes": counters["net_rx"],
        "network_tx_bytes": counters["net_tx"],
        "network_rx_bytes_per_second": round(net_rx_rate, 2) if previous else 0.0,
        "network_tx_bytes_per_second": round(net_tx_rate, 2) if previous else 0.0,
        "uptime_seconds": uptime,
        "os_name": "Windows",
        "os_version": profile["os_version"],
        "agent_version": AGENT_VERSION,
        "top_processes": _processes(profile, cpu, ram_used, spike),
        "drives": [
            {
                "mountpoint": "C:\\",
                "total_bytes": profile["disk_total"],
                "used_bytes": disk_used,
                "percent": profile["disk_percent"],
            }
        ],
        "reliability_monitoring_enabled": True,
    }


def _timeline(end: datetime) -> list[datetime]:
    """10-minute points for days 2-7, then 30-second points (the agent's real rate) for the last 24 hours."""
    points: list[datetime] = []
    moment = end - timedelta(days=7)
    while moment < end - timedelta(hours=24):
        points.append(moment)
        moment += timedelta(minutes=10)
    while moment <= end:
        points.append(moment)
        moment += timedelta(seconds=30)
    return points


INSERT_SAMPLE = """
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
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
"""


def _row(machine_id: int, sample: dict[str, Any]) -> tuple[Any, ...]:
    return (
        machine_id,
        sample["captured_at"],
        sample["captured_at"],
        sample["cpu_percent"],
        sample["ram_used_bytes"],
        sample["ram_total_bytes"],
        sample["ram_percent"],
        sample["disk_used_bytes"],
        sample["disk_total_bytes"],
        sample["disk_percent"],
        sample["disk_read_bytes"],
        sample["disk_write_bytes"],
        sample["disk_read_bytes_per_second"],
        sample["disk_write_bytes_per_second"],
        sample["network_rx_bytes"],
        sample["network_tx_bytes"],
        sample["network_rx_bytes_per_second"],
        sample["network_tx_bytes_per_second"],
        sample["uptime_seconds"],
        sample["os_name"],
        sample["os_version"],
        sample["agent_version"],
        json.dumps(sample["top_processes"], separators=(",", ":")),
        json.dumps(sample["drives"], separators=(",", ":")),
        1,
    )


def seed(database_path: Path, *, reset: bool, seed_value: int = 2026) -> dict[str, Any]:
    rng = random.Random(seed_value)
    database_path.parent.mkdir(parents=True, exist_ok=True)
    if reset:
        for suffix in ("", "-wal", "-shm"):
            Path(f"{database_path}{suffix}").unlink(missing_ok=True)
    elif database_path.exists():
        raise SystemExit(f"{database_path} already exists. Pass --reset to rebuild the demo data.")

    initialize_database(database_path)
    user = create_user(
        database_path,
        username=DEMO_USERNAME,
        display_name="Demo Administrator",
        password_hash=hash_password(DEMO_PASSWORD),
        role="admin",
        email="demo@syswatch.local",
        email_verified=True,
    )
    if user is None:
        raise SystemExit("Could not create the demo account.")

    now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    machines: list[dict[str, Any]] = []

    with closing(_connect(database_path)) as connection:
        connection.execute("PRAGMA foreign_keys=ON;")
        for profile in MACHINES:
            end = now if profile["online"] else now - timedelta(hours=3)
            identifier = str(uuid.uuid4())
            machine_id = connection.execute(
                """
                INSERT INTO machines (
                    hostname, display_name, identifier, agent_key_hash, owner_user_id,
                    created_at, last_seen_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
                """,
                (
                    profile["hostname"],
                    profile["display_name"],
                    identifier,
                    hash_token(new_token()),  # Unusable key: no real agent can impersonate it.
                    user["id"],
                    _iso(now - timedelta(days=7, minutes=5)),
                    _iso(end),
                ),
            ).fetchone()["id"]

            # Story beats shown on the charts and in the alert history.
            cpu_spike_start = now - timedelta(hours=20, minutes=12)
            cpu_spike_end = cpu_spike_start + timedelta(minutes=14)
            ram_spike_start = now - timedelta(days=3, hours=4)
            ram_spike_end = ram_spike_start + timedelta(minutes=40)

            previous: dict[str, Any] | None = None
            rows: list[tuple[Any, ...]] = []
            for moment in _timeline(end):
                cpu_override = None
                ram_override = None
                if profile["hostname"] == "LAB-PC-01" and cpu_spike_start <= moment <= cpu_spike_end:
                    cpu_override = _clamp(95 + rng.gauss(0, 2))
                if profile["hostname"] == "LAB-PC-02" and ram_spike_start <= moment <= ram_spike_end:
                    ram_override = _clamp(94 + rng.gauss(0, 1.5))
                sample = _sample(profile, moment, previous, rng, cpu_override=cpu_override, ram_override=ram_override)
                rows.append(_row(machine_id, sample))
                previous = sample
            for row in rows:
                connection.execute(INSERT_SAMPLE, row)

            if profile["hostname"] == "LAB-PC-01":
                _alert(connection, machine_id, 1, cpu_spike_start + timedelta(minutes=2), 98.4,
                       acknowledged=cpu_spike_start + timedelta(minutes=6), resolved=cpu_spike_end + timedelta(minutes=1))
                _event(connection, machine_id, "Service Control Manager", 7031, 2, "System", now - timedelta(days=2, hours=5), 5101)
            if profile["hostname"] == "LAB-PC-02":
                _alert(connection, machine_id, 2, ram_spike_start + timedelta(minutes=10), 96.7,
                       acknowledged=None, resolved=ram_spike_end + timedelta(minutes=1))
                _alert(connection, machine_id, 3, now - timedelta(hours=26), profile["disk_percent"],
                       acknowledged=None, resolved=None)
                _event(connection, machine_id, "Application Error", 1000, 2, "Application", now - timedelta(hours=5, minutes=40), 8801)
                _event(connection, machine_id, "Application Error", 1000, 2, "Application", now - timedelta(days=1, hours=2), 8790)
                _event(connection, machine_id, "Microsoft-Windows-Kernel-Power", 41, 1, "System", now - timedelta(days=4, hours=9), 4410)

            machines.append({"id": machine_id, "identifier": identifier, "profile": profile, "last": previous})

        # Two weeks of browser checks: a slow patch mid-week, then recovery.
        for days_ago, score, latency, responsiveness, compute in (
            (13, 79, 46.0, 84, 76), (11, 83, 39.5, 88, 80), (9, 81, 44.2, 86, 79),
            (7, 64, 118.0, 72, 70), (6, 71, 82.4, 80, 74), (5, 82, 41.0, 88, 79),
            (3, 86, 35.1, 90, 83), (2, 88, 33.5, 91, 85), (0, 91, 28.2, 94, 87),
        ):
            connection.execute(
                """
                INSERT INTO health_check_runs (
                    user_id, score, latency_ms, responsiveness_score, compute_score,
                    browser, logical_processors, device_memory_gb, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (user["id"], score, latency, responsiveness, compute, "Chrome", 8, 8.0,
                 _iso(now - timedelta(days=days_ago, hours=1))),
            )
        connection.commit()

    return {"user": user, "machines": machines}


def _alert(connection: Any, machine_id: int, rule_id: int, opened: datetime, peak: float, *,
           acknowledged: datetime | None, resolved: datetime | None) -> None:
    status = "resolved" if resolved else ("acknowledged" if acknowledged else "active")
    connection.execute(
        """
        INSERT INTO alerts (machine_id, alert_rule_id, status, opened_at, acknowledged_at, resolved_at, peak_value)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (machine_id, rule_id, status, _iso(opened),
         _iso(acknowledged) if acknowledged else None, _iso(resolved) if resolved else None, peak),
    )


def _event(connection: Any, machine_id: int, provider: str, event_id: int, level: int,
           channel: str, occurred: datetime, record_id: int) -> None:
    connection.execute(
        """
        INSERT INTO reliability_events (machine_id, provider, event_id, record_id, level, channel, occurred_at, received_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (machine_id, provider, event_id, record_id, level, channel, _iso(occurred), _iso(occurred + timedelta(seconds=30))),
    )


def run_live(database_path: Path, machines: list[dict[str, Any]], interval: int = 30) -> None:
    """Keep online demo computers reporting through the real ingestion path."""
    rng = random.Random()
    online = [machine for machine in machines if machine["profile"]["online"]]
    print(f"Live demo feed running: {len(online)} computers report every {interval}s. Press Ctrl+C to stop.")
    try:
        while True:
            moment = datetime.now(timezone.utc)
            for machine in online:
                sample = _sample(machine["profile"], moment, machine["last"], rng)
                insert_metric_sample(database_path, machine["id"], sample)
                machine["last"] = sample
            time.sleep(interval)
    except KeyboardInterrupt:
        print("Live demo feed stopped.")


def _load_machines(database_path: Path) -> list[dict[str, Any]]:
    """Rebuild live-feed state from an existing demo database."""
    profiles = {profile["hostname"]: profile for profile in MACHINES}
    machines = []
    with closing(_connect(database_path)) as connection:
        for row in connection.execute("SELECT id, hostname, identifier FROM machines").fetchall():
            profile = profiles.get(row["hostname"])
            if profile is None:
                continue
            last = connection.execute(
                "SELECT * FROM metric_samples WHERE machine_id = ? ORDER BY id DESC LIMIT 1", (row["id"],)
            ).fetchone()
            machines.append({"id": row["id"], "identifier": row["identifier"], "profile": profile,
                             "last": dict(last) if last else None})
    return machines


def main() -> None:
    parser = argparse.ArgumentParser(description="Build a SysWatch demo database for presentations")
    parser.add_argument("--database", default="./data/demo.db", help="Demo database path (default: ./data/demo.db)")
    parser.add_argument("--reset", action="store_true", help="Delete and rebuild the demo database")
    parser.add_argument("--live", action="store_true", help="Keep online computers reporting every 30 seconds")
    parser.add_argument("--live-only", action="store_true", help="Resume the live feed without rebuilding")
    arguments = parser.parse_args()
    database_path = Path(arguments.database)

    if arguments.live_only:
        run_live(database_path, _load_machines(database_path))
        return

    started = time.perf_counter()
    result = seed(database_path, reset=arguments.reset)
    print(f"Demo database ready: {database_path.resolve()} ({time.perf_counter() - started:.1f}s)")
    print(f"  Sign in with username '{DEMO_USERNAME}' and password '{DEMO_PASSWORD}'")
    for machine in result["machines"]:
        state = "online" if machine["profile"]["online"] else "offline (3h)"
        print(f"  - {machine['profile']['display_name']}: {state}")
    if arguments.live:
        run_live(database_path, result["machines"])


if __name__ == "__main__":
    main()
