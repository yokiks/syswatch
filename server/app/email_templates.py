"""HTML layout shared by every SysWatch email.

Email apps (Gmail especially) ignore <style> blocks and modern CSS, so this uses
tables and inline styles only. Every dynamic value is escaped. The plain-text
version of each email is still sent alongside, for apps that do not show HTML.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from html import escape

NAVY = "#0b1727"
INK = "#173d53"
MUTED = "#5f7682"
LINE = "#e2eaed"
PAGE = "#f1f6f9"
BLUE = "#0782aa"

TONES = {
    "info": {"accent": BLUE, "soft": "#e6f4fa", "text": "#075f7d", "label": ""},
    "good": {"accent": "#24a06b", "soft": "#e2f5ec", "text": "#1f6b4c", "label": "Healthy"},
    "warning": {"accent": "#d99a26", "soft": "#fdf3dc", "text": "#7f5a12", "label": "Warning"},
    "critical": {"accent": "#cd5263", "soft": "#fbe6e9", "text": "#8f2f3d", "label": "Critical"},
}

FONT = "font-family:'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;"


@dataclass
class TableRow:
    cells: list[str]
    tone: str | None = None  # colours the first cell's dot


@dataclass
class EmailContent:
    preheader: str                      # grey preview line shown in the inbox list
    heading: str
    intro: list[str]
    tone: str = "info"
    badge: str | None = None            # small pill above the heading, e.g. "Critical alert"
    facts: list[tuple[str, str]] = field(default_factory=list)
    callout_title: str | None = None
    callout: str | None = None
    items: list[tuple[str, str]] = field(default_factory=list)  # (tone, text) bullet list
    table_heading: str | None = None
    table_columns: list[str] = field(default_factory=list)
    table_rows: list[TableRow] = field(default_factory=list)
    button_label: str | None = None
    button_url: str | None = None
    notes: list[str] = field(default_factory=list)  # small grey text under the button
    footer: str = ""


def _dot(tone: str) -> str:
    color = TONES.get(tone, TONES["info"])["accent"]
    return (f'<span style="display:inline-block;width:9px;height:9px;border-radius:50%;'
            f'background:{color};margin-right:8px;vertical-align:middle;"></span>')


def render_email(content: EmailContent) -> str:
    tone = TONES.get(content.tone, TONES["info"])
    parts: list[str] = []

    if content.badge:
        parts.append(
            f'<div style="margin:0 0 12px;"><span style="display:inline-block;padding:4px 10px;border-radius:999px;'
            f'background:{tone["soft"]};color:{tone["text"]};font-size:12px;font-weight:700;">{escape(content.badge)}</span></div>'
        )
    parts.append(f'<h1 style="margin:0 0 12px;color:{INK};font-size:22px;line-height:1.3;font-weight:700;">{escape(content.heading)}</h1>')
    for paragraph in content.intro:
        parts.append(f'<p style="margin:0 0 12px;color:{MUTED};font-size:15px;line-height:1.6;">{escape(paragraph)}</p>')

    if content.items:
        lis = "".join(
            f'<tr><td style="padding:7px 0;color:{INK};font-size:14px;line-height:1.5;">{_dot(item_tone)}{escape(text)}</td></tr>'
            for item_tone, text in content.items
        )
        parts.append(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 14px;">{lis}</table>')

    if content.facts:
        rows = "".join(
            f'<tr><td style="padding:9px 14px;border-top:1px solid {LINE};color:{MUTED};font-size:13px;width:38%;">{escape(label)}</td>'
            f'<td style="padding:9px 14px;border-top:1px solid {LINE};color:{INK};font-size:14px;font-weight:600;">{escape(value)}</td></tr>'
            for label, value in content.facts
        )
        parts.append(
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 16px;border:1px solid {LINE};'
            f'border-radius:10px;border-collapse:separate;overflow:hidden;">{rows.replace("border-top:1px solid " + LINE + ";", "", 2)}</table>'
        )

    if content.callout:
        title = f'<strong style="display:block;margin-bottom:4px;color:{tone["text"]};">{escape(content.callout_title)}</strong>' if content.callout_title else ""
        parts.append(
            f'<div style="margin:4px 0 18px;padding:14px 16px;border-left:4px solid {tone["accent"]};border-radius:8px;'
            f'background:{tone["soft"]};color:{INK};font-size:14px;line-height:1.55;">{title}{escape(content.callout)}</div>'
        )

    if content.table_rows:
        if content.table_heading:
            parts.append(f'<h2 style="margin:8px 0 8px;color:{INK};font-size:15px;font-weight:700;">{escape(content.table_heading)}</h2>')
        head = "".join(
            f'<th align="{"left" if index == 0 else "right"}" style="padding:8px 12px;background:{PAGE};color:{MUTED};font-size:12px;font-weight:600;">{escape(column)}</th>'
            for index, column in enumerate(content.table_columns)
        )
        body = "".join(
            "<tr>" + "".join(
                f'<td align="{"left" if index == 0 else "right"}" style="padding:9px 12px;border-top:1px solid {LINE};color:{INK};font-size:13px;">'
                f'{_dot(row.tone) if index == 0 and row.tone else ""}{escape(cell)}</td>'
                for index, cell in enumerate(row.cells)
            ) + "</tr>"
            for row in content.table_rows
        )
        parts.append(
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border:1px solid {LINE};'
            f'border-radius:10px;border-collapse:separate;overflow:hidden;"><tr>{head}</tr>{body}</table>'
        )

    if content.button_label and content.button_url:
        parts.append(
            f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 16px;"><tr>'
            f'<td style="border-radius:8px;background:{tone["accent"] if content.tone == "critical" else BLUE};">'
            f'<a href="{escape(content.button_url, quote=True)}" style="display:inline-block;padding:12px 22px;color:#ffffff;'
            f'font-size:15px;font-weight:700;text-decoration:none;border-radius:8px;">{escape(content.button_label)}</a></td></tr></table>'
        )
        parts.append(
            f'<p style="margin:0 0 14px;color:{MUTED};font-size:12px;line-height:1.5;">If the button does not work, copy this link into your browser:<br>'
            f'<a href="{escape(content.button_url, quote=True)}" style="color:{BLUE};word-break:break-all;">{escape(content.button_url)}</a></p>'
        )
    for note in content.notes:
        parts.append(f'<p style="margin:0 0 8px;color:{MUTED};font-size:13px;line-height:1.5;">{escape(note)}</p>')

    body_html = "".join(parts)
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>{escape(content.heading)}</title></head>
<body style="margin:0;padding:0;background:{PAGE};{FONT}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{escape(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{PAGE};padding:28px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid {LINE};">
<tr><td style="background:{NAVY};padding:18px 28px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="width:30px;height:30px;border-radius:8px;background:#4fd1e8;color:{NAVY};font-size:17px;font-weight:800;text-align:center;line-height:30px;">&#8767;</td>
<td style="padding-left:10px;color:#ffffff;font-size:18px;font-weight:700;{FONT}">SysWatch</td>
</tr></table></td></tr>
<tr><td style="height:4px;background:{tone["accent"]};line-height:4px;font-size:0;">&nbsp;</td></tr>
<tr><td style="padding:28px 28px 16px;{FONT}">{body_html}</td></tr>
<tr><td style="padding:16px 28px 22px;border-top:1px solid {LINE};color:#8a9ba1;font-size:12px;line-height:1.5;{FONT}">{escape(content.footer)}</td></tr>
</table>
<p style="margin:14px 0 0;color:#8a9ba1;font-size:12px;{FONT}">SysWatch &middot; Computer health monitoring</p>
</td></tr></table>
</body></html>"""
