from __future__ import annotations

import argparse
import os
import socket
import sys
import time
from dataclasses import replace
from pathlib import Path

from syswatch_agent import __version__
from syswatch_agent.client import MetricSubmissionError, register_agent, submit_metric_sample
from syswatch_agent.collector import collect_metric_sample
from syswatch_agent.config import AgentConfig, load_agent_config, save_agent_config


DEFAULT_SERVER_URL = "http://127.0.0.1:8000"


def use_line_buffered_output() -> None:
    """Send each printed line out at once.

    The installed monitor's output is redirected to agent.log, and Python holds
    redirected output in a large buffer, so the log stayed empty while it ran.
    """
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure is not None:
            reconfigure(line_buffering=True)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Collect and submit SysWatch metrics")
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    process_environment = os.getenv("SYSWATCH_COLLECT_PROCESSES")
    reliability_environment = os.getenv("SYSWATCH_COLLECT_RELIABILITY_EVENTS")
    parser.add_argument(
        "--server-url",
        default=os.getenv("SYSWATCH_SERVER_URL") or None,
        help=f"Base URL of the SysWatch API server (default: the saved address, or {DEFAULT_SERVER_URL})",
    )
    parser.add_argument(
        "--interval",
        type=float,
        default=float(os.getenv("SYSWATCH_AGENT_INTERVAL_SECONDS", "30")),
        help="Seconds between samples (default: 30)",
    )
    parser.add_argument(
        "--once",
        action="store_true",
        help="Collect and submit one sample, then exit",
    )
    parser.add_argument(
        "--config-path",
        type=Path,
        default=Path(os.getenv("SYSWATCH_AGENT_CONFIG_PATH", "./data/agent.json")),
        help="Path used to store this agent's registration credentials",
    )
    parser.add_argument(
        "--device-code",
        "--enrollment-token",
        dest="device_code",
        default=os.getenv("SYSWATCH_DEVICE_CODE") or os.getenv("SYSWATCH_AGENT_ENROLLMENT_TOKEN"),
        help="One-time device code generated in the owner's SysWatch dashboard",
    )
    process_group = parser.add_mutually_exclusive_group()
    process_group.add_argument(
        "--collect-processes",
        dest="collect_processes",
        action="store_true",
        help="Opt in to submitting process names, IDs, CPU, and memory usage",
    )
    process_group.add_argument(
        "--no-collect-processes",
        dest="collect_processes",
        action="store_false",
        help="Disable process diagnostics while keeping general monitoring active",
    )
    parser.set_defaults(
        collect_processes=None if process_environment is None else process_environment.strip().lower() in {"1", "true", "yes", "on"}
    )
    reliability_group = parser.add_mutually_exclusive_group()
    reliability_group.add_argument("--collect-reliability-events", dest="collect_reliability_events", action="store_true", help="Opt in to limited Windows reliability event metadata")
    reliability_group.add_argument("--no-collect-reliability-events", dest="collect_reliability_events", action="store_false", help="Disable Windows reliability event collection")
    parser.set_defaults(
        collect_reliability_events=None if reliability_environment is None else reliability_environment.strip().lower() in {"1", "true", "yes", "on"}
    )
    return parser.parse_args()


def ensure_registration(
    server_url: str | None,
    config_path: Path,
    device_code: str | None,
) -> AgentConfig:
    existing = load_agent_config(config_path)
    # A new device code always registers again, so a computer whose key was revoked
    # (or that was removed from the dashboard) can reconnect without deleting files.
    if existing is not None and not device_code:
        return existing

    if not device_code:
        raise MetricSubmissionError(
            "this agent is not registered; generate a device code in the SysWatch dashboard "
            "and pass --device-code CODE"
        )

    server_url = (server_url or (existing.server_url if existing else None) or DEFAULT_SERVER_URL).rstrip("/")
    hostname = socket.gethostname()
    registration = register_agent(server_url, hostname, device_code)
    config = AgentConfig(
        server_url=server_url,
        machine_id=registration["machine_id"],
        agent_key=registration["agent_key"],
        hostname=registration["hostname"],
        collect_processes=existing.collect_processes if existing else False,
        collect_reliability_events=existing.collect_reliability_events if existing else False,
    )
    save_agent_config(config_path, config)
    print(f"Registered {hostname} and saved credentials to {config_path}")
    return config


def collect_and_submit(config: AgentConfig) -> None:
    sample = collect_metric_sample(collect_processes=config.collect_processes, collect_reliability_events=config.collect_reliability_events)
    stored = submit_metric_sample(
        config.server_url,
        sample.as_payload(),
        config.machine_id,
        config.agent_key,
    )
    print(
        "Submitted sample "
        f"#{stored['id']} for {stored['hostname']}: "
        f"CPU {stored['cpu_percent']:.1f}% | RAM {stored['ram_percent']:.1f}%"
    )


def main() -> None:
    use_line_buffered_output()
    args = parse_args()
    if args.interval <= 0:
        raise SystemExit("--interval must be greater than zero")

    try:
        config = ensure_registration(args.server_url, args.config_path, args.device_code)
    except MetricSubmissionError as error:
        raise SystemExit(f"Agent registration failed: {error}") from error

    # An address given on the command line (or in SYSWATCH_SERVER_URL) wins over the saved
    # one, so a moved server only needs a new --server-url, not a fresh registration.
    if args.server_url and args.server_url.rstrip("/") != config.server_url.rstrip("/"):
        config = replace(config, server_url=args.server_url.rstrip("/"))
        save_agent_config(args.config_path, config)
        print(f"Server address updated to {config.server_url}")

    if args.collect_processes is not None and args.collect_processes != config.collect_processes:
        config = replace(config, collect_processes=args.collect_processes)
        save_agent_config(args.config_path, config)
        print("Process diagnostics enabled: names and resource usage only" if args.collect_processes else "Process diagnostics disabled")

    if args.collect_reliability_events is not None and args.collect_reliability_events != config.collect_reliability_events:
        config = replace(config, collect_reliability_events=args.collect_reliability_events)
        save_agent_config(args.config_path, config)
        print("Windows reliability event metadata enabled" if args.collect_reliability_events else "Windows reliability event metadata disabled")

    while True:
        try:
            collect_and_submit(config)
        except MetricSubmissionError as error:
            print(f"Metric submission failed: {error}")
            if args.once:
                raise SystemExit(1) from error
        except Exception as error:  # noqa: BLE001 - one bad reading must not stop monitoring
            # Without this, a rare collection error would end the background agent until
            # the next Windows sign-in. Log it and try again at the next interval.
            print(f"Metric collection failed: {type(error).__name__}: {error}")
            if args.once:
                raise SystemExit(1) from error

        if args.once:
            return

        try:
            time.sleep(args.interval)
        except KeyboardInterrupt:
            print("\nSysWatch agent stopped.")
            return


if __name__ == "__main__":
    main()

