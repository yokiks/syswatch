from __future__ import annotations

import json
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


class MetricSubmissionError(RuntimeError):
    """Raised when a metric sample cannot be delivered to the server."""


def _post_json(
    endpoint: str,
    payload: dict[str, Any],
    headers: dict[str, str],
    timeout_seconds: float,
    failure: str,
) -> dict[str, Any]:
    """POST JSON and return the decoded reply, or raise MetricSubmissionError.

    Every delivery problem (HTTP error, unreachable host, dropped connection,
    timeout, or a reply that is not JSON) becomes MetricSubmissionError, so the
    agent loop can log it and retry instead of exiting.
    """
    request = Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", **headers},
        method="POST",
    )
    try:
        with urlopen(request, timeout=timeout_seconds) as response:
            body = response.read().decode("utf-8")
    except HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        raise MetricSubmissionError(f"{failure} with HTTP {error.code}: {detail}") from error
    except URLError as error:
        raise MetricSubmissionError(f"could not reach {endpoint}: {error.reason}") from error
    except TimeoutError as error:
        raise MetricSubmissionError(f"{endpoint} did not respond within {timeout_seconds:g} seconds") from error
    except OSError as error:
        # Includes dropped or reset connections, e.g. while the server restarts.
        raise MetricSubmissionError(f"connection to {endpoint} failed: {error}") from error

    try:
        decoded = json.loads(body)
    except ValueError as error:
        raise MetricSubmissionError(f"{endpoint} returned a reply that is not JSON") from error
    if not isinstance(decoded, dict):
        raise MetricSubmissionError(f"{endpoint} returned an unexpected reply")
    return decoded


def submit_metric_sample(
    server_url: str,
    payload: dict[str, Any],
    machine_id: str,
    agent_key: str,
    timeout_seconds: float = 10,
) -> dict[str, Any]:
    return _post_json(
        f"{server_url.rstrip('/')}/api/v1/agent/metrics",
        payload,
        {"X-Machine-ID": machine_id, "X-Agent-Key": agent_key},
        timeout_seconds,
        "server rejected the metric sample",
    )


def register_agent(
    server_url: str,
    hostname: str,
    device_code: str,
    timeout_seconds: float = 10,
) -> dict[str, Any]:
    return _post_json(
        f"{server_url.rstrip('/')}/api/v1/agent/register",
        {"hostname": hostname},
        {"X-Agent-Enrollment-Token": device_code},
        timeout_seconds,
        "agent registration failed",
    )
