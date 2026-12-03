from __future__ import annotations

import json
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


class MetricSubmissionError(RuntimeError):
    """Raised when a metric sample cannot be delivered to the server."""


def submit_metric_sample(
    server_url: str,
    payload: dict[str, Any],
    machine_id: str,
    agent_key: str,
    timeout_seconds: float = 10,
) -> dict[str, Any]:
    endpoint = f"{server_url.rstrip('/')}/api/v1/agent/metrics"
    request = Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "X-Machine-ID": machine_id,
            "X-Agent-Key": agent_key,
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=timeout_seconds) as response:
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        body = error.read().decode("utf-8", errors="replace")
        raise MetricSubmissionError(
            f"server rejected the metric sample with HTTP {error.code}: {body}"
        ) from error
    except URLError as error:
        raise MetricSubmissionError(f"could not reach {endpoint}: {error.reason}") from error


def register_agent(
    server_url: str,
    hostname: str,
    device_code: str,
    timeout_seconds: float = 10,
) -> dict[str, Any]:
    endpoint = f"{server_url.rstrip('/')}/api/v1/agent/register"
    request = Request(
        endpoint,
        data=json.dumps({"hostname": hostname}).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "X-Agent-Enrollment-Token": device_code,
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=timeout_seconds) as response:
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        body = error.read().decode("utf-8", errors="replace")
        raise MetricSubmissionError(
            f"agent registration failed with HTTP {error.code}: {body}"
        ) from error
    except URLError as error:
        raise MetricSubmissionError(f"could not reach {endpoint}: {error.reason}") from error
