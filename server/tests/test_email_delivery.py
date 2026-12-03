import json
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from app.config import Settings, load_env_file
from app.email_delivery import EmailDeliveryError, deliver_email, smtp_is_configured


def test_local_delivery_writes_development_outbox(tmp_path: Path) -> None:
    outbox = tmp_path / "email-outbox.log"
    settings = Settings(
        host="127.0.0.1",
        port=8000,
        database_path=tmp_path / "test.db",
        email_outbox_path=outbox,
    )

    deliver_email(
        settings,
        recipient="owner@example.com",
        subject="Verify your SysWatch email",
        message="Open the test link",
    )

    record = json.loads(outbox.read_text(encoding="utf-8").strip())
    assert record["recipient"] == "owner@example.com"
    assert record["subject"] == "Verify your SysWatch email"
    assert record["message"] == "Open the test link"


def test_starttls_smtp_delivery_authenticates_and_sends(tmp_path: Path) -> None:
    settings = Settings(
        host="0.0.0.0",
        port=8000,
        database_path=tmp_path / "test.db",
        email_delivery="smtp",
        smtp_host="smtp.example.com",
        smtp_port=587,
        smtp_username="smtp-user",
        smtp_password="smtp-password",
        smtp_from="SysWatch <no-reply@example.com>",
        smtp_security="starttls",
    )
    client = MagicMock()
    client.__enter__.return_value = client

    with patch("app.email_delivery.smtplib.SMTP", return_value=client) as smtp:
        deliver_email(
            settings,
            recipient="owner@example.com",
            subject="Reset your SysWatch password",
            message="Open the reset link",
        )

    smtp.assert_called_once_with("smtp.example.com", 587, timeout=15)
    client.starttls.assert_called_once()
    client.login.assert_called_once_with("smtp-user", "smtp-password")
    sent = client.send_message.call_args.args[0]
    assert sent["To"] == "owner@example.com"
    assert sent["From"] == "SysWatch <no-reply@example.com>"


def test_incomplete_or_unknown_email_delivery_is_rejected(tmp_path: Path) -> None:
    incomplete = Settings(
        host="0.0.0.0",
        port=8000,
        database_path=tmp_path / "test.db",
        email_delivery="smtp",
        smtp_host="smtp.example.com",
    )
    assert smtp_is_configured(incomplete) is False
    with pytest.raises(EmailDeliveryError):
        deliver_email(
            incomplete,
            recipient="owner@example.com",
            subject="Test",
            message="Test",
        )


def test_env_file_loads_without_overriding_existing_environment(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "# local email configuration\n"
        "SYSWATCH_EMAIL_DELIVERY=smtp\n"
        'SYSWATCH_SMTP_FROM="SysWatch <no-reply@example.com>"\n'
        "INVALID LINE\n",
        encoding="utf-8",
    )
    monkeypatch.delenv("SYSWATCH_EMAIL_DELIVERY", raising=False)
    monkeypatch.setenv("SYSWATCH_SMTP_FROM", "existing@example.com")

    load_env_file(env_file)

    assert __import__("os").environ["SYSWATCH_EMAIL_DELIVERY"] == "smtp"
    assert __import__("os").environ["SYSWATCH_SMTP_FROM"] == "existing@example.com"
