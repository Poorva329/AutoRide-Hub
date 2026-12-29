import csv
import io
from datetime import datetime, timezone
from fpdf import FPDF
from fpdf.enums import XPos, YPos


def _safe_ascii(text) -> str:
    if text is None:
        return "-"
    s = str(text)
    s = s.replace("₹", "INR ").replace("—", "-").replace("–", "-").replace("→", "->")
    return s.encode("latin-1", "replace").decode("latin-1")


def generate_csv_bytes(headers: list[str], rows: list[list]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    for row in rows:
        writer.writerow(["" if x is None else str(x) for x in row])
    return buf.getvalue().encode("utf-8-sig")


class _ReportPDF(FPDF):
    def __init__(self, title: str, subtitle: str):
        super().__init__(orientation="L", unit="mm", format="A4")
        self.report_title = _safe_ascii(title)
        self.report_subtitle = _safe_ascii(subtitle)
        self.set_auto_page_break(auto=True, margin=14)

    def header(self):
        self.set_fill_color(16, 45, 74)  # Navy
        self.rect(0, 0, 297, 22, "F")
        self.set_text_color(255, 255, 255)
        self.set_font("Helvetica", "B", 14)
        self.set_xy(12, 5)
        self.cell(0, 7, f"AutoRide Hub  |  {self.report_title}", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
        self.set_font("Helvetica", "", 9)
        self.set_xy(12, 12)
        self.set_text_color(200, 232, 230)
        self.cell(0, 6, self.report_subtitle)
        self.set_y(28)

    def footer(self):
        self.set_y(-11)
        self.set_font("Helvetica", "I", 8)
        self.set_text_color(120, 134, 150)
        ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        self.cell(0, 6, f"Generated {ts}  |  AutoRide Hub Official Monitoring Export  |  Page {self.page_no()}", align="C")


def generate_pdf_bytes(title: str, subtitle: str, headers: list[str], rows: list[list], summary_lines: list[str] | None = None) -> bytes:
    pdf = _ReportPDF(title, subtitle)
    pdf.add_page()

    if summary_lines:
        pdf.set_fill_color(235, 245, 244)
        pdf.set_text_color(20, 43, 69)
        pdf.set_font("Helvetica", "B", 9)
        box_h = 6 * len(summary_lines) + 4
        pdf.rect(12, pdf.get_y(), 273, box_h, "F")
        y0 = pdf.get_y() + 2
        for idx, line in enumerate(summary_lines):
            pdf.set_xy(15, y0 + idx * 6)
            pdf.cell(267, 5, _safe_ascii(line))
        pdf.set_y(y0 + len(summary_lines) * 6 + 6)

    if not headers:
        pdf.set_font("Helvetica", "", 10)
        pdf.set_text_color(80, 95, 110)
        pdf.cell(0, 8, "No columns defined for this report.")
        return bytes(pdf.output())

    usable_w = 273.0
    col_w = usable_w / max(1, len(headers))

    # Table header
    pdf.set_fill_color(13, 128, 131)  # Teal
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 8)
    pdf.set_x(12)
    for h in headers:
        pdf.cell(col_w, 7, _safe_ascii(h)[:28], border=1, fill=True, align="L")
    pdf.ln()

    # Table rows
    pdf.set_font("Helvetica", "", 7.5)
    pdf.set_text_color(25, 40, 58)
    if not rows:
        pdf.set_x(12)
        pdf.cell(usable_w, 8, "No records found matching this report criteria.", border=1, align="C")
        pdf.ln()
    else:
        for i, row in enumerate(rows):
            if i % 2 == 1:
                pdf.set_fill_color(245, 248, 252)
            else:
                pdf.set_fill_color(255, 255, 255)
            pdf.set_x(12)
            for cell_val in row:
                txt = _safe_ascii(cell_val)
                if len(txt) > 32:
                    txt = txt[:29] + "..."
                pdf.cell(col_w, 6.2, txt, border=1, fill=True, align="L")
            pdf.ln()

    return bytes(pdf.output())
