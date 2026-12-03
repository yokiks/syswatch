import json
import sqlite3
from dataclasses import replace
from datetime import datetime, timedelta, timezone

from app.alert_emails import send_pending_alert_emails
from app.config import get_settings
from app.database import (
    create_user,
    initialize_database,
    insert_metric_sample,
    register_machine,
    update_notification_preferences,
)
from tests.test_alert_evaluation import _sample


def _setup(tmp_path, *, verified=True, email_alerts=True, notify_critical=True):
    database = tmp_path / "alerts.db"
    initialize_database(database)
    user = create_user(
        database, username="owner", display_name="Lab Owner", password_hash="x", role="viewer",
        email="owner@example.com",
    )
    connection = sqlite3.connect(database)
    connection.execute("UPDATE users SET email_verified = ? WHERE id = ?", (int(verified), user["id"]))
    connection.commit()
    connection.close()
    update_notification_preferences(database, user["id"], {
        "browser_notifications_enabled": False,
        "notify_critical": notify_critical,
        "notify_warning": False,
        "email_alerts_enabled": email_alerts,
    })
    machine = register_machine(
        database, hostname="LAB-PC-02", display_name=None, identifier="pc-2", agent_key_hash="h",
        owner_user_id=user["id"],
    )
    settings = replace(
        get_settings(),
        database_path=database,
        email_delivery="local",
        email_outbox_path=tmp_path / "outbox.log",
        public_url="http://syswatch.test",
    )
    return settings, machine["id"]


def _open_cpu_alert(settings, machine_id, started_minutes_ago=5):
    start = datetime.now(timezone.utc) - timedelta(minutes=started_minutes_ago)
    for index, cpu in enumerate([95.0, 97.0, 99.0, 96.0, 94.0]):  # 120 seconds above 90%
        insert_metric_sample(settings.database_path, machine_id, _sample(start + timedelta(seconds=30 * index), cpu))


def _sent(settings):
    if not settings.email_outbox_path.exists():
        return []
    return [json.loads(line) for line in settings.email_outbox_path.read_text(encoding="utf-8").splitlines()]


def test_new_alert_is_emailed_once_to_the_owner(tmp_path):
    settings, machine_id = _setup(tmp_path)
    _open_cpu_alert(settings, machine_id)

    assert send_pending_alert_emails(settings) == 1
    [email] = _sent(settings)
    assert email["recipient"] == "owner@example.com"
    assert email["subject"] == "[SysWatch] Critical: Sustained high CPU on LAB-PC-02"
    assert "Reading: 99.0% (alert limit 90.0%)" in email["message"]
    assert "http://syswatch.test/dashboard#alerts" in email["message"]

    # The alert stays open, but it is never emailed a second time.
    assert send_pending_alert_emails(settings) == 0
    assert len(_sent(settings)) == 1


def test_no_email_unless_turned_on_and_verified(tmp_path):
    for options in ({"email_alerts": False}, {"verified": False}, {"notify_critical": False}):
        folder = tmp_path / "-".join(options)
        folder.mkdir()
        settings, machine_id = _setup(folder, **options)
        _open_cpu_alert(settings, machine_id)
        assert send_pending_alert_emails(settings) == 0, options
        assert _sent(settings) == []


def test_old_alerts_are_not_emailed(tmp_path):
    settings, machine_id = _setup(tmp_path)
    _open_cpu_alert(settings, machine_id, started_minutes_ago=60)
    assert send_pending_alert_emails(settings) == 0


def test_offline_computer_is_emailed(tmp_path):
    settings, machine_id = _setup(tmp_path)
    connection = sqlite3.connect(settings.database_path)
    gone = (datetime.now(timezone.utc) - timedelta(minutes=3)).isoformat()
    connection.execute("UPDATE machines SET last_seen_at = ? WHERE id = ?", (gone, machine_id))
    connection.commit()
    connection.close()

    assert send_pending_alert_emails(settings) == 1
    [email] = _sent(settings)
    assert email["subject"] == "[SysWatch] Critical: Monitor offline on LAB-PC-02"
    assert "Offline for: 3 minutes" in email["message"]


def _enable_weekly(settings, enabled=True):
    connection = sqlite3.connect(settings.database_path)
    connection.execute("UPDATE notification_preferences SET weekly_summary_enabled = ?", (int(enabled),))
    connection.commit()
    connection.close()


def test_weekly_summary_is_sent_once_per_week(tmp_path):
    from app.weekly_summary import send_due_weekly_summaries

    settings, machine_id = _setup(tmp_path, email_alerts=False)
    _open_cpu_alert(settings, machine_id)  # a busy computer with an open alert
    _enable_weekly(settings)

    assert send_due_weekly_summaries(settings) == 1
    [email] = _sent(settings)
    assert email["recipient"] == "owner@example.com"
    assert email["subject"] == "[SysWatch] Weekly summary: 1 computer: 0 healthy, 1 needs attention."
    assert "LAB-PC-02: needs attention (1 open alert, CPU averaged 96%)" in email["message"]
    assert "Busiest computer: LAB-PC-02 (CPU averaged 96%, peak 99%)." in email["message"]
    assert "Alerts this week: 1." in email["message"]

    # Not again until 7 days have passed.
    assert send_due_weekly_summaries(settings) == 0


def test_weekly_summary_only_when_turned_on(tmp_path):
    from app.weekly_summary import send_due_weekly_summaries

    settings, _ = _setup(tmp_path)
    assert send_due_weekly_summaries(settings) == 0
    assert _sent(settings) == []


def test_emails_include_a_designed_html_version(tmp_path):
    from app.weekly_summary import send_due_weekly_summaries

    settings, machine_id = _setup(tmp_path)
    _open_cpu_alert(settings, machine_id)
    _enable_weekly(settings)
    send_pending_alert_emails(settings)
    send_due_weekly_summaries(settings)

    alert_email, summary_email = _sent(settings)
    assert alert_email["html"].startswith("<!DOCTYPE html>")
    assert "Critical alert" in alert_email["html"]
    assert 'href="http://syswatch.test/dashboard#alerts"' in alert_email["html"]
    assert "Each computer this week" in summary_email["html"]
    assert "LAB-PC-02 needs attention: 1 open alert, CPU averaged 96%." in summary_email["html"]


def test_html_email_escapes_computer_names():
    from app.email_templates import EmailContent, render_email

    html = render_email(EmailContent(preheader="x", heading='<script>alert("pc")</script>', intro=[]))
    assert "<script>" not in html
    assert "&lt;script&gt;" in html
