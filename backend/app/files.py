"""CSV and PDF downloads."""
import csv
import io
import re
from pathlib import Path

from fpdf import FPDF, FontFace

from .db import now

FONTS = Path(__file__).parent / "fonts"


def _show(column: dict, value):
    if value is None:
        return ""
    if column.get("money"):
        return f"{value / 100:,.2f}"
    return re.sub(r"^(\d{4})-(\d\d)(?:-(\d\d))?$", lambda d: "/".join(filter(None, (d[3], d[2], d[1]))), str(value))


def _head(column: dict) -> str:
    return column["label"] + (" (GHS)" if column.get("money") else "")


def to_csv(report: dict) -> bytes:
    def safe(column, value):
        # A cell that starts like a formula would run in Excel, so it is marked as text.
        if column.get("money") and value is not None:
            return f"{value / 100:.2f}"
        return f"'{value}" if isinstance(value, str) and value.startswith(("=", "+", "-", "@", "\t", "\r")) else value
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(_head(c) for c in report["columns"])
    for row in [*report["rows"], *([report["totals"]] if report["rows"] else [])]:
        writer.writerow(safe(c, row.get(c["key"])) for c in report["columns"])
    return ("\ufeff" + buffer.getvalue()).encode()


def _document(title: str, sub: str, landscape=False) -> FPDF:
    pdf = FPDF(orientation="L" if landscape else "P")
    pdf.add_font("D", "", FONTS / "DejaVuSans.ttf")
    pdf.add_font("D", "B", FONTS / "DejaVuSans-Bold.ttf")
    pdf.set_auto_page_break(True, 15)
    pdf.add_page()
    pdf.set_font("D", "B", 16)
    pdf.cell(0, 9, "The Word Events Centre", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("D", "", 11)
    pdf.cell(0, 7, title, new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("D", "", 8)
    pdf.set_text_color(110)
    pdf.cell(0, 6, sub, new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(0)
    pdf.ln(3)
    return pdf


def to_pdf(report: dict, period: str) -> bytes:
    columns = report["columns"]
    pdf = _document(report["title"], f"{period}. Printed {now():%d/%m/%Y %H:%M}.", landscape=len(columns) > 5)
    pdf.set_font("D", "", 7 if len(columns) > 7 else 8)
    rows = report["rows"]
    aligned = ["RIGHT" if rows and all(isinstance(r.get(c["key"]), int | float) for r in rows) else "LEFT" for c in columns]
    with pdf.table(headings_style=FontFace(emphasis="BOLD", fill_color=(242, 238, 230)), text_align=aligned, borders_layout="HORIZONTAL_LINES", line_height=5) as table:
        for line in [{c["key"]: _head(c) for c in columns}, *rows]:
            row = table.row()
            for c in columns:
                row.cell(line[c["key"]] if line.get(c["key"]) == _head(c) else _show(c, line.get(c["key"])))
        if rows:
            row = table.row()
            for c in columns:
                row.cell(_show(c, report["totals"].get(c["key"])), style=FontFace(emphasis="BOLD"))
    return bytes(pdf.output())


def receipt(payment: dict, booking: dict, hall: str, business: dict, paid: int) -> bytes:
    pdf = _document("Payment receipt", f"Receipt {payment['_id']:06d}. Printed {now():%d/%m/%Y}.")
    how = {"PAYSTACK": "Paystack", "CASH": "Cash", "MOBILE_MONEY": "Mobile money", "BANK_TRANSFER": "Bank transfer", "CARD": "Card"}[payment["method"]]
    refunded = sum(r["amount"] for r in payment["refunds"] if r["status"] == "PROCESSED")
    lines = [
        ("Received from", booking["contactName"]), ("Booking", booking["reference"]), ("Event", f"{booking['eventType']}, {hall}"), ("Event date", f"{booking['startsAt']:%d/%m/%Y at %H:%M}"),
        ("Paid on", f"{payment['receivedAt']:%d/%m/%Y}"), ("Method", how), ("Payment reference", payment["reference"] or "None"), ("Amount", f"GHS {payment['amount'] / 100:,.2f}"),
        *([("Refunded", f"GHS {refunded / 100:,.2f}")] if refunded else []),
        ("Booking total", f"GHS {booking['total'] / 100:,.2f}"), ("Paid so far", f"GHS {paid / 100:,.2f}"), ("Balance", f"GHS {max(0, booking['total'] - paid) / 100:,.2f}"),
    ]
    pdf.set_font("D", "", 10)
    with pdf.table(first_row_as_headings=False, col_widths=(35, 65), borders_layout="HORIZONTAL_LINES", line_height=8) as table:
        for label, value in lines:
            row = table.row()
            row.cell(label)
            row.cell(value, style=FontFace(emphasis="BOLD") if label == "Amount" else None)
    pdf.ln(6)
    pdf.set_font("D", "", 9)
    pdf.multi_cell(0, 5, f"{business['businessName']}, {business['address']}. {business['phone']}")
    return bytes(pdf.output())
