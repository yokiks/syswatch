from __future__ import annotations

import socket
import platform
import re
import subprocess
import xml.etree.ElementTree as ET
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import psutil

from syswatch_agent import __version__


@dataclass(frozen=True)
class ProcessMetric:
    pid: int
    name: str
    cpu_percent: float
    memory_percent: float
    memory_bytes: int


@dataclass(frozen=True)
class DriveMetric:
    mountpoint: str
    total_bytes: int
    used_bytes: int
    percent: float


@dataclass(frozen=True)
class ReliabilityEvent:
    provider: str
    event_id: int
    record_id: int
    level: int
    channel: str
    occurred_at: str


@dataclass(frozen=True)
class MetricSample:
    hostname: str
    captured_at: str
    cpu_percent: float
    ram_used_bytes: int
    ram_total_bytes: int
    ram_percent: float
    disk_used_bytes: int
    disk_total_bytes: int
    disk_percent: float
    disk_read_bytes: int
    disk_write_bytes: int
    network_rx_bytes: int
    network_tx_bytes: int
    uptime_seconds: int
    os_name: str
    os_version: str
    agent_version: str
    top_processes: list[ProcessMetric]
    drives: list[DriveMetric]
    reliability_events: list[ReliabilityEvent]
    reliability_monitoring_enabled: bool

    def as_payload(self) -> dict[str, Any]:
        return asdict(self)


def _prepare_process_measurements() -> list[psutil.Process]:
    processes: list[psutil.Process] = []
    for process in psutil.process_iter(["pid", "name"]):
        try:
            process.cpu_percent(interval=None)
            processes.append(process)
        except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
            continue
    return processes


def _finish_process_measurements(processes: list[psutil.Process]) -> list[ProcessMetric]:
    logical_cpus = max(1, psutil.cpu_count(logical=True) or 1)
    measured: list[ProcessMetric] = []
    for process in processes:
        try:
            name = (process.name() or "Unknown process").strip()[:255]
            measured.append(
                ProcessMetric(
                    pid=process.pid,
                    name=name,
                    cpu_percent=round(min(100.0, process.cpu_percent(interval=None) / logical_cpus), 2),
                    memory_percent=round(min(100.0, process.memory_percent()), 2),
                    memory_bytes=max(0, int(process.memory_info().rss)),
                )
            )
        except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
            continue

    top_cpu = sorted(measured, key=lambda item: item.cpu_percent, reverse=True)[:5]
    top_memory = sorted(measured, key=lambda item: item.memory_bytes, reverse=True)[:5]
    selected = {item.pid: item for item in (*top_cpu, *top_memory)}
    return sorted(
        selected.values(),
        key=lambda item: (item.cpu_percent, item.memory_bytes),
        reverse=True,
    )[:10]


def _collect_drives() -> list[DriveMetric]:
    drives: list[DriveMetric] = []
    seen: set[str] = set()
    for partition in psutil.disk_partitions(all=False):
        mountpoint = partition.mountpoint.strip()
        normalized = mountpoint.casefold()
        if not mountpoint or normalized in seen:
            continue
        try:
            usage = psutil.disk_usage(mountpoint)
        except (OSError, PermissionError):
            continue
        if usage.total <= 0:
            continue
        seen.add(normalized)
        drives.append(
            DriveMetric(
                mountpoint=mountpoint[:20],
                total_bytes=int(usage.total),
                used_bytes=int(usage.used),
                percent=round(float(usage.percent), 2),
            )
        )
    return drives[:32]


def _collect_reliability_events() -> list[ReliabilityEvent]:
    if platform.system() != "Windows":
        return []
    events: list[ReliabilityEvent] = []
    namespace = {"e": "http://schemas.microsoft.com/win/2004/08/events/event"}
    query = "*[System[(Level=1 or Level=2) and TimeCreated[timediff(@SystemTime) <= 300000]]]"
    for channel in ("System", "Application"):
        try:
            completed = subprocess.run(
                ["wevtutil", "qe", channel, f"/q:{query}", "/f:xml", "/c:10", "/rd:true"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=6,
                check=False,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            if completed.returncode != 0 or not completed.stdout.strip():
                continue
            xml_text = re.sub(r"<\?xml[^>]*\?>", "", completed.stdout)
            root = ET.fromstring(f"<Events>{xml_text}</Events>")
        except (OSError, subprocess.SubprocessError, ET.ParseError):
            continue
        for event in root.findall(".//e:Event", namespace):
            system = event.find("e:System", namespace)
            if system is None:
                continue
            provider = system.find("e:Provider", namespace)
            event_id = system.findtext("e:EventID", default="0", namespaces=namespace)
            record_id = system.findtext("e:EventRecordID", default="0", namespaces=namespace)
            level = system.findtext("e:Level", default="2", namespaces=namespace)
            time_created = system.find("e:TimeCreated", namespace)
            occurred_at = time_created.get("SystemTime", "") if time_created is not None else ""
            try:
                parsed = ReliabilityEvent(
                    provider=(provider.get("Name", "Windows") if provider is not None else "Windows")[:120],
                    event_id=int(event_id),
                    record_id=int(record_id),
                    level=int(level),
                    channel=channel,
                    occurred_at=occurred_at,
                )
            except (TypeError, ValueError):
                continue
            if parsed.record_id > 0 and parsed.occurred_at:
                events.append(parsed)
    return sorted(events, key=lambda item: item.occurred_at, reverse=True)[:20]


def collect_metric_sample(*, collect_processes: bool = False, collect_reliability_events: bool = False) -> MetricSample:
    memory = psutil.virtual_memory()
    disk = psutil.disk_usage(Path.home().anchor)
    network = psutil.net_io_counters()
    disk_io = psutil.disk_io_counters()
    now = datetime.now(timezone.utc)
    process_measurements = _prepare_process_measurements() if collect_processes else []
    cpu_percent = round(psutil.cpu_percent(interval=1.0), 2)
    top_processes = _finish_process_measurements(process_measurements) if collect_processes else []

    return MetricSample(
        hostname=socket.gethostname(),
        captured_at=now.isoformat(),
        cpu_percent=cpu_percent,
        ram_used_bytes=int(memory.used),
        ram_total_bytes=int(memory.total),
        ram_percent=round(float(memory.percent), 2),
        disk_used_bytes=int(disk.used),
        disk_total_bytes=int(disk.total),
        disk_percent=round(float(disk.percent), 2),
        disk_read_bytes=int(disk_io.read_bytes) if disk_io else 0,
        disk_write_bytes=int(disk_io.write_bytes) if disk_io else 0,
        network_rx_bytes=int(network.bytes_recv),
        network_tx_bytes=int(network.bytes_sent),
        uptime_seconds=max(0, int(now.timestamp() - psutil.boot_time())),
        os_name=platform.system(),
        os_version=platform.release(),
        agent_version=__version__,
        top_processes=top_processes,
        drives=_collect_drives(),
        reliability_events=_collect_reliability_events() if collect_reliability_events else [],
        reliability_monitoring_enabled=collect_reliability_events,
    )
