from __future__ import annotations

import json
import smtplib
import ssl
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path

from app.config import Settings


class EmailDeliveryError(RuntimeError):
    """Raised when a configured external email transport cannot deliver."""


def write_development_email(
    outbox_path: Path,
    *,
    recipient: str,
    subject: str,
    message: str,
    html: str | None = None,
) -> None:
    """Append one local-only email record without exposing it through the API."""
    outbox_path.parent.mkdir(parents=True, exist_ok=True)
    record = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "recipient": recipient,
        "subject": subject,
        "message": message,
    }
    if html:
        record["html"] = html
    with outbox_path.open("a", encoding="utf-8") as stream:
        stream.write(json.dumps(record, ensure_ascii=True) + "\n")


def smtp_is_configured(settings: Settings) -> bool:
    return bool(
        settings.email_delivery == "smtp"
        and settings.smtp_host
        and 1 <= settings.smtp_port <= 65535
        and settings.smtp_username
        and settings.smtp_password
        and settings.smtp_from
        and settings.smtp_security in {"starttls", "ssl"}
    )


def send_smtp_email(
    settings: Settings,
    *,
    recipient: str,
    subject: str,
    message: str,
    html: str | None = None,
) -> None:
    if not smtp_is_configured(settings):
        raise EmailDeliveryError("SMTP delivery is selected but its configuration is incomplete")

    email = EmailMessage()
    email["From"] = settings.smtp_from
    email["To"] = recipient
    email["Subject"] = subject
    email.set_content(message)
    if html:
        email.add_alternative(html, subtype="html")  # Gmail shows this; other apps fall back to the text
    context = ssl.create_default_context()

    try:
        if settings.smtp_security == "ssl":
            with smtplib.SMTP_SSL(
                settings.smtp_host,
                settings.smtp_port,
                timeout=15,
                context=context,
            ) as client:
                client.login(settings.smtp_username, settings.smtp_password)
                client.send_message(email)
        else:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as client:
                client.ehlo()
                client.starttls(context=context)
                client.ehlo()
                client.login(settings.smtp_username, settings.smtp_password)
                client.send_message(email)
    except (OSError, smtplib.SMTPException) as error:
        raise EmailDeliveryError("The transactional email provider could not deliver the message") from error


def deliver_email(
    settings: Settings,
    *,
    recipient: str,
    subject: str,
    message: str,
    html: str | None = None,
) -> None:
    if settings.email_delivery == "local":
        write_development_email(
            settings.email_outbox_path,
            recipient=recipient,
            subject=subject,
            message=message,
            html=html,
        )
        return
    if settings.email_delivery == "smtp":
        send_smtp_email(
            settings,
            recipient=recipient,
            subject=subject,
            message=message,
            html=html,
        )
        return
    raise EmailDeliveryError("SYSWATCH_EMAIL_DELIVERY must be either local or smtp")
