"""Weekly health summary email: one short message per user, at most once every 7 days."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from app.config import Settings
from app.database import get_weekly_summary, record_weekly_summary_sent, users_due_for_weekly_summary
from app.email_delivery import EmailDeliveryError, deliver_email
from app.email_templates import EmailContent, TableRow, render_email

logger = logging.getLogger("syswatch.weekly_summary")

SUMMARY_INTERVAL = timedelta(days=7)


def _name(machine: dict[str, Any]) -> str:
    return machine["display_name"] or machine["hostname"]


def _since(last_seen_at: str) -> str:
    seen = datetime.fromisoformat(str(last_seen_at).replace("Z", "+00:00"))
    minutes = max(1, round((datetime.now(timezone.utc) - seen).total_seconds() / 60))
    if minutes < 60:
        return f"{minutes} min"
    hours = minutes // 60
    return f"{hours} h" if hours < 48 else f"{hours // 24} days"


def machine_state(machine: dict[str, Any]) -> str:
    """offline, attention, or healthy (same thresholds the dashboard uses)."""
    if not machine["online"]:
        return "offline"
    if machine["open_alerts"] or (machine["disk_percent"] or 0) >= 85 or (machine["average_cpu"] or 0) >= 80:
        return "attention"
    return "healthy"


def compose_weekly_summary(user: dict[str, Any], summary: dict[str, Any], public_url: str) -> tuple[str, str]:
    machines = summary["machines"]
    states = {state: [m for m in machines if machine_state(m) == state] for state in ("healthy", "attention", "offline")}
    total = len(machines)

    if total == 0:
        headline = "No computers are connected yet."
    elif not states["attention"] and not states["offline"]:
        headline = f"All {total} computer{'s' if total != 1 else ''} looked healthy this week."
    else:
        parts = [f"{len(states['healthy'])} healthy"]
        if states["attention"]:
            parts.append(f"{len(states['attention'])} need{'s' if len(states['attention']) == 1 else ''} attention")
        if states["offline"]:
            parts.append(f"{len(states['offline'])} offline")
        headline = f"{total} computer{'s' if total != 1 else ''}: " + ", ".join(parts) + "."

    lines = [f"Hi {user['display_name']},", "", f"Your SysWatch week in review. {headline}", ""]

    for machine in states["offline"]:
        lines.append(f"- {_name(machine)}: offline for {_since(machine['last_seen_at'])}. Check that it is on and SysWatch Monitor is running.")
    for machine in states["attention"]:
        reasons = []
        if machine["open_alerts"]:
            reasons.append(f"{machine['open_alerts']} open alert{'s' if machine['open_alerts'] != 1 else ''}")
        if (machine["disk_percent"] or 0) >= 85:
            reasons.append(f"system drive {machine['disk_percent']:.0f}% full")
        if (machine["average_cpu"] or 0) >= 80:
            reasons.append(f"CPU averaged {machine['average_cpu']:.0f}%")
        lines.append(f"- {_name(machine)}: needs attention ({', '.join(reasons)}).")
    if states["offline"] or states["attention"]:
        lines.append("")

    measured = [m for m in machines if m["average_cpu"] is not None]
    if measured:
        busiest = max(measured, key=lambda m: m["average_cpu"])
        lines.append(f"Busiest computer: {_name(busiest)} (CPU averaged {busiest['average_cpu']:.0f}%, peak {busiest['peak_cpu']:.0f}%).")
    alerts_this_week = sum(int(m["alerts_this_week"]) for m in machines)
    lines.append(f"Alerts this week: {alerts_this_week}.")
    if machines:
        lines.append("")
        lines.append("Each computer this week (average CPU / memory, drive used):")
        for machine in machines:
            cpu = "--" if machine["average_cpu"] is None else f"{machine['average_cpu']:.0f}%"
            ram = "--" if machine["average_ram"] is None else f"{machine['average_ram']:.0f}%"
            disk = "--" if machine["disk_percent"] is None else f"{machine['disk_percent']:.0f}%"
            lines.append(f"  {_name(machine)}: {cpu} / {ram}, drive {disk}")

    lines += [
        "",
        f"Open SysWatch: {public_url}/dashboard",
        "",
        "You get this email because the weekly summary is on in SysWatch (Account page).",
    ]
    subject = f"[SysWatch] Weekly summary: {headline}"

    items: list[tuple[str, str]] = []
    for machine in states["offline"]:
        items.append(("critical", f"{_name(machine)} is offline ({_since(machine['last_seen_at'])}). Check that it is on and SysWatch Monitor is running."))
    for machine in states["attention"]:
        reasons = []
        if machine["open_alerts"]:
            reasons.append(f"{machine['open_alerts']} open alert{'s' if machine['open_alerts'] != 1 else ''}")
        if (machine["disk_percent"] or 0) >= 85:
            reasons.append(f"system drive {machine['disk_percent']:.0f}% full")
        if (machine["average_cpu"] or 0) >= 80:
            reasons.append(f"CPU averaged {machine['average_cpu']:.0f}%")
        items.append(("warning", f"{_name(machine)} needs attention: {', '.join(reasons)}."))
    facts = [
        ("Computers", f"{total} ({len(states['healthy'])} healthy, {len(states['attention'])} need attention, {len(states['offline'])} offline)"),
        ("Alerts this week", str(alerts_this_week)),
    ]
    if measured:
        facts.append(("Busiest computer", f"{_name(busiest)}: CPU averaged {busiest['average_cpu']:.0f}%, peak {busiest['peak_cpu']:.0f}%"))
    state_tone = {"healthy": "good", "attention": "warning", "offline": "critical"}
    rows = [
        TableRow(
            cells=[
                _name(machine),
                "--" if machine["average_cpu"] is None else f"{machine['average_cpu']:.0f}%",
                "--" if machine["average_ram"] is None else f"{machine['average_ram']:.0f}%",
                "--" if machine["disk_percent"] is None else f"{machine['disk_percent']:.0f}%",
            ],
            tone=state_tone[machine_state(machine)],
        )
        for machine in machines
    ]
    html = render_email(EmailContent(
        preheader=headline,
        tone="warning" if items else "good" if total else "info",
        badge="Weekly summary",
        heading=headline,
        intro=[f"Hi {user['display_name']}, here is your SysWatch week in review."],
        items=items,
        facts=facts,
        table_heading="Each computer this week" if rows else None,
        table_columns=["Computer", "Avg CPU", "Avg memory", "Drive used"],
        table_rows=rows,
        button_label="Open SysWatch",
        button_url=f"{public_url}/dashboard",
        footer="You get this email because the weekly summary is on in SysWatch (Account page).",
    ))
    return subject, "\n".join(lines), html


def send_weekly_summary(settings: Settings, user: dict[str, Any]) -> None:
    """Build and send one user's summary now. Raises EmailDeliveryError if sending fails."""
    summary = get_weekly_summary(settings.database_path, int(user["id"]))
    subject, body, html = compose_weekly_summary(user, summary, settings.public_url)
    deliver_email(settings, recipient=user["email"], subject=subject, message=body, html=html)
    record_weekly_summary_sent(settings.database_path, int(user["id"]))


def send_due_weekly_summaries(settings: Settings) -> int:
    """Send the summary to everyone who is due. Returns how many were sent."""
    sent_before = (datetime.now(timezone.utc) - SUMMARY_INTERVAL).isoformat()
    sent = 0
    for user in users_due_for_weekly_summary(settings.database_path, sent_before):
        try:
            send_weekly_summary(settings, user)
            sent += 1
        except EmailDeliveryError:
            logger.exception("Could not email the weekly summary to user %s", user["id"])
    return sent
