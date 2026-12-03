"""The agent must keep running through network and collection failures.

Uses only the standard library so the agent needs no extra test dependencies:
    python -m unittest discover -s tests
"""

from __future__ import annotations

import argparse
import socket
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from syswatch_agent import main as agent_main
from syswatch_agent.client import MetricSubmissionError, submit_metric_sample
from syswatch_agent.config import AgentConfig


def _one_shot_server(reply: bytes | None, delay: float = 0.0) -> int:
    """Accept one request, then send `reply` (or just close) after `delay` seconds."""
    listener = socket.socket()
    listener.bind(("127.0.0.1", 0))
    listener.listen(1)
    port = listener.getsockname()[1]

    def handle() -> None:
        connection, _ = listener.accept()
        # Read the whole request first; closing with unread data makes Windows reset the connection.
        received = b""
        while b"\r\n\r\n" not in received:
            received += connection.recv(65536)
        headers, _, body = received.partition(b"\r\n\r\n")
        length = next((int(line.split(b":", 1)[1]) for line in headers.split(b"\r\n") if line.lower().startswith(b"content-length:")), 0)
        while len(body) < length:
            body += connection.recv(65536)
        time.sleep(delay)
        if reply is not None:
            connection.sendall(reply)
            connection.shutdown(socket.SHUT_WR)
        connection.close()
        listener.close()

    threading.Thread(target=handle, daemon=True).start()
    return port


def _http(status: str, body: bytes, content_type: str = "application/json") -> bytes:
    return (
        f"HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\n"
        f"Content-Length: {len(body)}\r\nConnection: close\r\n\r\n"
    ).encode() + body


class ClientFailureTests(unittest.TestCase):
    def submit(self, port: int) -> dict:
        return submit_metric_sample(f"http://127.0.0.1:{port}", {"cpu_percent": 1}, "machine", "key", timeout_seconds=1)

    def test_successful_reply_is_returned(self) -> None:
        port = _one_shot_server(_http("201 Created", b'{"id": 7, "hostname": "PC"}'))
        self.assertEqual(self.submit(port)["id"], 7)

    def test_dropped_connection_is_a_submission_error(self) -> None:
        with self.assertRaises(MetricSubmissionError):
            self.submit(_one_shot_server(None))

    def test_timeout_is_a_submission_error(self) -> None:
        with self.assertRaises(MetricSubmissionError):
            self.submit(_one_shot_server(None, delay=2.5))

    def test_non_json_reply_is_a_submission_error(self) -> None:
        with self.assertRaises(MetricSubmissionError):
            self.submit(_one_shot_server(_http("200 OK", b"<html>proxy page</html>", "text/html")))

    def test_http_error_is_a_submission_error(self) -> None:
        with self.assertRaisesRegex(MetricSubmissionError, "HTTP 401"):
            self.submit(_one_shot_server(_http("401 Unauthorized", b'{"detail": "Invalid agent key"}')))

    def test_unreachable_server_is_a_submission_error(self) -> None:
        unused = socket.socket()
        unused.bind(("127.0.0.1", 0))
        port = unused.getsockname()[1]
        unused.close()
        with self.assertRaises(MetricSubmissionError):
            self.submit(port)


class AgentLoopTests(unittest.TestCase):
    def test_loop_keeps_running_after_unexpected_collection_error(self) -> None:
        args = argparse.Namespace(
            interval=30.0, once=False, config_path=Path("unused.json"), server_url="http://127.0.0.1:1",
            device_code=None, collect_processes=None, collect_reliability_events=None,
        )
        config = AgentConfig(server_url="http://127.0.0.1:1", machine_id="m", agent_key="k", hostname="PC")
        attempts = []

        def flaky_submit(_config: AgentConfig) -> None:
            attempts.append(len(attempts))
            if len(attempts) == 1:
                raise RuntimeError("disk counters unavailable")
            if len(attempts) == 2:
                raise MetricSubmissionError("server restarting")

        sleeps = []

        def fake_sleep(seconds: float) -> None:
            sleeps.append(seconds)
            if len(sleeps) == 3:
                raise KeyboardInterrupt

        with mock.patch.object(agent_main, "parse_args", return_value=args), \
             mock.patch.object(agent_main, "ensure_registration", return_value=config), \
             mock.patch.object(agent_main, "collect_and_submit", side_effect=flaky_submit), \
             mock.patch.object(agent_main.time, "sleep", side_effect=fake_sleep), \
             mock.patch("builtins.print"):
            agent_main.main()

        self.assertEqual(len(attempts), 3, "the agent should retry after each failure")


class ServerUrlTests(unittest.TestCase):
    def run_once(self, saved_url: str, given_url: str | None) -> AgentConfig:
        import tempfile
        from syswatch_agent.config import load_agent_config, save_agent_config

        with tempfile.TemporaryDirectory() as folder:
            config_path = Path(folder, "agent.json")
            save_agent_config(config_path, AgentConfig(server_url=saved_url, machine_id="m", agent_key="k", hostname="PC"))
            args = argparse.Namespace(
                interval=30.0, once=True, config_path=config_path, server_url=given_url,
                device_code=None, collect_processes=None, collect_reliability_events=None,
            )
            used = []
            with mock.patch.object(agent_main, "parse_args", return_value=args),                  mock.patch.object(agent_main, "collect_and_submit", side_effect=used.append),                  mock.patch("builtins.print"):
                agent_main.main()
            self.assertEqual(used[0].server_url, load_agent_config(config_path).server_url)
            return used[0]

    def test_new_server_url_replaces_the_saved_one(self) -> None:
        self.assertEqual(self.run_once("http://old:8000", "http://new:8000/").server_url, "http://new:8000")

    def test_saved_server_url_is_kept_when_none_is_given(self) -> None:
        self.assertEqual(self.run_once("http://old:8000", None).server_url, "http://old:8000")


if __name__ == "__main__":
    unittest.main()
