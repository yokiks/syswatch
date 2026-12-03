"""Email alerts: tell a computer's owner when one of its alerts opens.

A background job (started by the server) calls `send_pending_alert_emails` every
30 seconds. Each alert is emailed at most once, and only to owners who turned on
"Email me alerts" and have a verified email address.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from app.config import Settings
from app.database import claim_alert_emails
from app.email_delivery import EmailDeliveryError, deliver_email
from app.email_templates import EmailContent, render_email
from app.weekly_summary import send_due_weekly_summaries

logger = logging.getLogger("syswatch.alert_emails")

CHECK_INTERVAL_SECONDS = 30
# Only alerts opened this recently are emailed, so turning the feature on (or restarting
# the server) never sends a burst of messages about old problems.
RECENT_ALERT_WINDOW = timedelta(minutes=10)

_ADVICE = {
    "cpu_percent": "Open the Troubleshoot page to see which programs used the most CPU, and close any that are stuck.",
    "ram_percent": "Close programs or browser tabs that are not needed. If this keeps happening, the computer may need more memory.",
    "disk_percent": "Free up space on the system drive: empty the Recycle Bin, remove old downloads, or run Disk Cleanup.",
    "agent_offline_seconds": "Check that the computer is turned on and connected to the network, and that SysWatch Monitor is running.",
    "disk_activity_mib_per_second": "Check for large copies, updates, or antivirus scans that may be slowing the computer.",
    "network_activity_mib_per_second": "Check for large downloads, uploads, or updates using the connection.",
}


def _format_value(metric: str, value: float) -> str:
    if metric == "agent_offline_seconds":
        minutes = round(value / 60)
        if minutes < 60:
            return f"{max(minutes, 1)} minute{'s' if minutes != 1 else ''}"
        hours, minutes = divmod(minutes, 60)
        return f"{hours} h {minutes} min" if minutes else f"{hours} h"
    if metric.endswith("_mib_per_second"):
        return f"{value:.1f} MiB/s"
    return f"{value:.1f}%"


def compose_alert_email(alert: dict[str, Any], public_url: str) -> tuple[str, str, str]:
    """Return (subject, plain-text body, HTML body) for one alert row from claim_alert_emails."""
    computer = alert["machine_display_name"] or alert["hostname"]
    severity = "Critical" if alert["severity"] == "critical" else "Warning"
    metric = alert["metric"]
    opened = datetime.fromisoformat(str(alert["opened_at"]).replace("Z", "+00:00"))
    opened_text = opened.astimezone().strftime("%b %d, %Y %I:%M %p").replace(" 0", " ")

    if metric == "agent_offline_seconds":
        reading = f"Offline for: {_format_value(metric, float(alert['peak_value']))}"
    else:
        reading = (
            f"Reading: {_format_value(metric, float(alert['peak_value']))} "
            f"(alert limit {_format_value(metric, float(alert['threshold']))})"
        )

    subject = f"[SysWatch] {severity}: {alert['rule_name']} on {computer}"
    body = "\n".join(
        [
            f"Hi {alert['user_display_name']},",
            "",
            f"SysWatch opened a {severity.lower()} alert for {computer}.",
            "",
            f"Alert: {alert['rule_name']}",
            reading,
            f"Started: {opened_text}",
            "",
            f"What to do: {_ADVICE.get(metric, 'Open SysWatch to review the computer.')}",
            "",
            f"View the alert: {public_url}/dashboard#alerts",
            "",
            "You get this email because email alerts are on in SysWatch (Account page).",
            "Each alert is emailed once; you will not get repeats while it stays open.",
        ]
    )
    advice = _ADVICE.get(metric, "Open SysWatch to review the computer.")
    if metric == "agent_offline_seconds":
        reading_fact = ("Offline for", _format_value(metric, float(alert["peak_value"])))
    else:
        reading_fact = ("Reading", f"{_format_value(metric, float(alert['peak_value']))} (limit {_format_value(metric, float(alert['threshold']))})")
    html = render_email(EmailContent(
        preheader=f"{alert['rule_name']} on {computer}. {advice}",
        tone="critical" if alert["severity"] == "critical" else "warning",
        badge=f"{severity} alert",
        heading=f"{alert['rule_name']} on {computer}",
        intro=[f"Hi {alert['user_display_name']}, SysWatch opened a {severity.lower()} alert for {computer}."],
        facts=[("Computer", computer), ("Alert", alert["rule_name"]), reading_fact, ("Started", opened_text)],
        callout_title="What to do",
        callout=advice,
        button_label="View the alert",
        button_url=f"{public_url}/dashboard#alerts",
        footer="You get this email because email alerts are on in SysWatch (Account page). "
               "Each alert is emailed once; you will not get repeats while it stays open.",
    ))
    return subject, body, html


def send_pending_alert_emails(settings: Settings) -> int:
    """Email every newly opened alert that qualifies. Returns how many were sent."""
    opened_since = (datetime.now(timezone.utc) - RECENT_ALERT_WINDOW).isoformat()
    sent = 0
    for alert in claim_alert_emails(settings.database_path, opened_since):
        subject, body, html = compose_alert_email(alert, settings.public_url)
        try:
            deliver_email(settings, recipient=alert["email"], subject=subject, message=body, html=html)
            sent += 1
        except EmailDeliveryError:
            logger.exception("Could not email alert %s", alert["alert_id"])
    return sent


async def run_alert_email_loop(get_settings: Any) -> None:
    """Every 30 seconds: email new alerts and any weekly summaries that are due."""
    while True:
        try:
            settings = get_settings()
            await asyncio.to_thread(send_pending_alert_emails, settings)
            await asyncio.to_thread(send_due_weekly_summaries, settings)
        except Exception:  # noqa: BLE001 - keep emailing after a temporary error
            logger.exception("Scheduled email check failed")
        await asyncio.sleep(CHECK_INTERVAL_SECONDS)
