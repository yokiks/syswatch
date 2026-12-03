from __future__ import annotations

import io
import math
from datetime import datetime, timezone
from typing import Any

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


NAVY = colors.HexColor("#0B1727")
TEAL = colors.HexColor("#159BC4")
PALE = colors.HexColor("#F1F6F9")
GRID = colors.HexColor("#DCE7ED")
MUTED = colors.HexColor("#607985")
GREEN = colors.HexColor("#167650")


def _number(value: Any) -> float | None:
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _percent(value: Any) -> str:
    number = _number(value)
    return "--" if number is None else f"{number:.1f}%"


def _bytes(value: Any) -> str:
    number = _number(value)
    if number is None:
        return "--"
    return f"{number / (1024 ** 3):.1f} GiB"


def _timestamp(value: Any) -> str:
    if not value:
        return "--"
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    except ValueError:
        return str(value)


def _stats(rows: list[dict[str, Any]], field: str) -> tuple[str, str, str]:
    values = [number for row in rows if (number := _number(row.get(field))) is not None]
    if not values:
        return "--", "--", "--"
    return f"{min(values):.1f}%", f"{sum(values) / len(values):.1f}%", f"{max(values):.1f}%"


def _sample_rows(rows: list[dict[str, Any]], maximum: int = 500) -> list[dict[str, Any]]:
    if len(rows) <= maximum:
        return rows
    step = math.ceil(len(rows) / maximum)
    sampled = rows[::step]
    if sampled[-1] is not rows[-1]:
        sampled.append(rows[-1])
    return sampled


def build_performance_pdf(
    rows: list[dict[str, Any]],
    *,
    hours: int,
    machine_identifier: str | None,
) -> bytes:
    output = io.BytesIO()
    page_width, page_height = landscape(A4)
    document = SimpleDocTemplate(
        output,
        pagesize=(page_width, page_height),
        rightMargin=16 * mm,
        leftMargin=16 * mm,
        topMargin=18 * mm,
        bottomMargin=14 * mm,
        title="SysWatch Performance Report",
        author="SysWatch",
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "SysWatchTitle",
        parent=styles["Title"],
        fontName="Helvetica-Bold",
        fontSize=20,
        leading=24,
        textColor=NAVY,
        alignment=TA_LEFT,
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "SysWatchSubtitle",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=12,
        textColor=MUTED,
    )
    section_style = ParagraphStyle(
        "SysWatchSection",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=10,
        leading=13,
        textColor=NAVY,
        spaceBefore=4,
        spaceAfter=7,
    )
    body_style = ParagraphStyle(
        "SysWatchBody",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=8,
        leading=11,
        textColor=MUTED,
    )

    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    hostnames = sorted({str(row.get("hostname") or "Unknown") for row in rows})
    scope = ", ".join(hostnames) if hostnames else (machine_identifier or "Selected machine")
    story: list[Any] = [
        Paragraph("SysWatch Performance Report", title_style),
        Paragraph(
            f"Scope: {scope} &nbsp;&nbsp; | &nbsp;&nbsp; Range: Last {hours} hours &nbsp;&nbsp; | &nbsp;&nbsp; Generated: {generated_at}",
            subtitle_style,
        ),
        Spacer(1, 4 * mm),
    ]

    if not rows:
        story.extend(
            [
                Paragraph("No telemetry available", section_style),
                Paragraph(
                    "No metric samples were found for this machine and date range.",
                    body_style,
                ),
            ]
        )
    else:
        cpu = _stats(rows, "cpu_percent")
        ram = _stats(rows, "ram_percent")
        disk = _stats(rows, "disk_percent")
        summary_data = [
            ["Metric", "Minimum", "Average", "Maximum"],
            ["CPU utilization", *cpu],
            ["Memory utilization", *ram],
            ["Disk utilization", *disk],
        ]
        summary = Table(summary_data, colWidths=[58 * mm, 34 * mm, 34 * mm, 34 * mm])
        summary.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTNAME", (0, 1), (0, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("TEXTCOLOR", (1, 1), (-1, -1), GREEN),
                    ("BACKGROUND", (0, 1), (-1, -1), PALE),
                    ("GRID", (0, 0), (-1, -1), 0.5, GRID),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.extend(
            [
                KeepTogether([Paragraph("Utilization summary", section_style), summary]),
                Spacer(1, 4 * mm),
                Paragraph("Telemetry samples", section_style),
            ]
        )

        sampled_rows = _sample_rows(rows)
        table_data: list[list[str]] = [
            ["Captured (UTC)", "Computer", "CPU", "Memory", "Disk", "RAM used", "Network RX", "Network TX"]
        ]
        for row in sampled_rows:
            table_data.append(
                [
                    _timestamp(row.get("captured_at")),
                    str(row.get("hostname") or "--"),
                    _percent(row.get("cpu_percent")),
                    _percent(row.get("ram_percent")),
                    _percent(row.get("disk_percent")),
                    _bytes(row.get("ram_used_bytes")),
                    _bytes(row.get("network_rx_bytes")),
                    _bytes(row.get("network_tx_bytes")),
                ]
            )
        telemetry = Table(
            table_data,
            repeatRows=1,
            colWidths=[43 * mm, 37 * mm, 19 * mm, 22 * mm, 19 * mm, 25 * mm, 25 * mm, 25 * mm],
        )
        telemetry.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), TEAL),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                    ("FONTSIZE", (0, 0), (-1, -1), 6.5),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PALE]),
                    ("GRID", (0, 0), (-1, -1), 0.35, GRID),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 3.25),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3.25),
                ]
            )
        )
        story.append(telemetry)
        if len(sampled_rows) < len(rows):
            story.extend(
                [
                    Spacer(1, 3 * mm),
                    Paragraph(
                        f"Showing {len(sampled_rows)} evenly sampled records from {len(rows)} total records. Download CSV for the complete raw dataset.",
                        body_style,
                    ),
                ]
            )

    def decorate_page(canvas: Any, doc: Any) -> None:
        canvas.saveState()
        canvas.setFillColor(NAVY)
        canvas.rect(0, page_height - 10 * mm, page_width, 10 * mm, stroke=0, fill=1)
        canvas.setFillColor(colors.white)
        canvas.setFont("Helvetica-Bold", 9)
        canvas.drawString(16 * mm, page_height - 6.5 * mm, "SysWatch")
        canvas.setFillColor(MUTED)
        canvas.setFont("Helvetica", 7)
        canvas.drawString(16 * mm, 8 * mm, "Private system monitoring report")
        canvas.drawRightString(page_width - 16 * mm, 8 * mm, f"Page {doc.page}")
        canvas.restoreState()

    document.build(story, onFirstPage=decorate_page, onLaterPages=decorate_page)
    return output.getvalue()
