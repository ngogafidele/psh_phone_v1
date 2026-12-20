"""Prime School Hub - sample student report card (PDF).

Run:  python report-card-sample.py Sample-Report-Card.pdf
Needs reportlab.

A sample for discussing how report cards could look in the app; nothing in the
app produces it yet. The student and every mark are made up. The shape follows
common Rwandan practice: per subject and term, a continuous assessment (CAT)
mark and an end-of-term exam mark; each subject weighted by its own maximum;
three terms and an annual result; conduct out of 40 per term, as the app's
Discipline feature scores it; and a promotion decision at the end of the year.
"""
import sys

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle,
)

OUT = sys.argv[1] if len(sys.argv) > 1 else "Sample-Report-Card.pdf"

# Inked for paper, as in service-agreement.py and lib/pdf/print-style.ts:
# black text, a dark grey that prints solid, lines that survive a photocopy,
# and nothing under 9pt except the footer note.
NAVY = colors.HexColor("#1F3A5F")
TINT = colors.HexColor("#EEF2F7")
BAND = colors.HexColor("#F3F4F6")
INK = colors.HexColor("#000000")
MUTED = colors.HexColor("#374151")
RULE = colors.HexColor("#4B5563")
LINE = colors.HexColor("#9CA3AF")

PAGE = landscape(A4)
MARGIN = 14 * mm
CW = PAGE[0] - 2 * MARGIN
SANS, SANS_B = "Helvetica", "Helvetica-Bold"

SCHOOL = "Kigali Heights Academy"
SCHOOL_PLACE = "Gasabo District, Kigali"
SCHOOL_CONTACT = "P.O. Box 0000 Kigali  ·  0788 000 000"
YEAR = "2025-2026"
STUDENT = {
    "Name": "Uwase Aline Marie",
    "Student ID": "KHA20250014",
    "Class": "Primary 5 A",
    "Gender": "Female",
    "Parent 1": "Mukamana Marie",
}
CLASS_SIZE = 38
TERM_NAMES = ["Term 1", "Term 2", "Term 3"]

# Each subject's maximum per term, split evenly between CAT and exam. The
# maximum is the subject's weight: Mathematics counts for more than Creative
# Arts. The marks are (CAT, exam) obtained in each of the three terms.
SUBJECTS = [
    ("Mathematics", 100, [(41, 38), (44, 40), (45, 43)]),
    ("English", 100, [(39, 35), (40, 37), (42, 39)]),
    ("Kinyarwanda", 80, [(35, 33), (36, 34), (37, 35)]),
    ("Science and Elementary Technology", 100, [(36, 31), (38, 35), (40, 36)]),
    ("Social and Religious Studies", 80, [(31, 28), (33, 30), (34, 32)]),
    ("French", 60, [(21, 18), (22, 20), (24, 21)]),
    ("Creative Arts", 40, [(17, 16), (18, 17), (18, 18)]),
    ("Physical Education", 40, [(18, 17), (19, 18), (19, 18)]),
]
POSITIONS = [7, 5, 4]           # in the class, each term
ANNUAL_POSITION = 5
CONDUCT = [36, 38, 39]          # out of 40 per term (the Discipline score)
REMARKS = [
    "A good start. Keep practising French reading.",
    "Clear progress in Science. Well done.",
    "Steady, hard-working learner. Ready for Primary 6.",
]
HEAD_REMARK = "A very good year. Promoted to Primary 6."
PROMOTION_MARK = 50             # annual percentage needed to be promoted


def pct(part, whole):
    return round(100 * part / whole, 1)


def style(name, **kw):
    base = dict(fontName=SANS, fontSize=9, leading=11.5, textColor=INK)
    base.update(kw)
    return ParagraphStyle(name, **base)


P = style("p")
P_MUTED = style("muted", textColor=MUTED)
P_SMALL = style("small", fontSize=8, leading=10, textColor=MUTED)
TITLE = style("title", fontName=SANS_B, fontSize=16, leading=19, textColor=NAVY)
SUB = style("sub", fontSize=9.5, leading=12, textColor=MUTED)
RIGHT_TITLE = style("rtitle", fontName=SANS_B, fontSize=13, leading=16,
                    textColor=NAVY, alignment=TA_RIGHT)
RIGHT_SUB = style("rsub", fontSize=9.5, leading=12, textColor=MUTED, alignment=TA_RIGHT)
CELL_B = style("cellb", fontName=SANS_B)
SECTION = style("section", fontName=SANS_B, fontSize=9, leading=11, textColor=NAVY)


def header():
    left = [
        Paragraph(SCHOOL, TITLE),
        Paragraph(f"{SCHOOL_PLACE}  ·  {SCHOOL_CONTACT}", SUB),
    ]
    right = [
        Paragraph("STUDENT REPORT CARD", RIGHT_TITLE),
        Paragraph(f"Academic year {YEAR}  ·  Annual report", RIGHT_SUB),
    ]
    table = Table([[left, right]], colWidths=[CW * 0.6, CW * 0.4])
    table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("LINEBELOW", (0, 0), (-1, 0), 1.5, NAVY),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
    ]))
    return table


def student_strip():
    cells = []
    for label, value in STUDENT.items():
        cells.append([Paragraph(label.upper(), P_SMALL), Paragraph(value, CELL_B)])
    table = Table([cells], colWidths=[CW / len(cells)] * len(cells))
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), TINT),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
    ]))
    return table


def marks_table():
    head1 = ["Subject", "Max per term", "", ""]
    head2 = ["", "CAT", "Exam", "Total"]
    for name in TERM_NAMES:
        head1 += [name, "", ""]
        head2 += ["CAT", "Exam", "Total"]
    head1 += ["Annual", "", ""]
    head2 += ["Max", "Total", "%"]

    rows = [head1, head2]
    term_totals = [0, 0, 0]
    term_max = 0
    for subject, maximum, terms in SUBJECTS:
        half = maximum // 2
        row = [subject, half, half, maximum]
        annual = 0
        for i, (cat, exam) in enumerate(terms):
            assert cat <= half and exam <= half, subject
            row += [cat, exam, cat + exam]
            term_totals[i] += cat + exam
            annual += cat + exam
        row += [maximum * 3, annual, f"{pct(annual, maximum * 3):.1f}"]
        rows.append(row)
        term_max += maximum

    annual_total = sum(term_totals)
    annual_max = term_max * 3
    first_summary = len(rows)

    # Summary rows: one figure per block (the max, each term, the year),
    # written in the block's first cell, which the spans below widen.
    total_row = ["Total", term_max, "", ""]
    pct_row = ["Percentage", "", "", ""]
    pos_row = ["Position in class", "", "", ""]
    conduct_row = ["Conduct (out of 40)", 40, "", ""]
    for i in range(3):
        total_row += [term_totals[i], "", ""]
        pct_row += [f"{pct(term_totals[i], term_max):.1f}%", "", ""]
        pos_row += [f"{POSITIONS[i]} / {CLASS_SIZE}", "", ""]
        conduct_row += [CONDUCT[i], "", ""]
    total_row += [annual_max, annual_total, ""]
    pct_row += [f"{pct(annual_total, annual_max):.1f}%", "", ""]
    pos_row += [f"{ANNUAL_POSITION} / {CLASS_SIZE}", "", ""]
    conduct_row += [120, sum(CONDUCT), f"{pct(sum(CONDUCT), 120):.1f}"]
    rows += [total_row, pct_row, pos_row, conduct_row]

    subject_w = 62 * mm
    num_w = (CW - subject_w) / 15
    table = Table(rows, colWidths=[subject_w] + [num_w] * 15, repeatRows=2)

    last = len(rows) - 1
    commands = [
        ("FONT", (0, 0), (-1, -1), SANS, 9),
        ("TEXTCOLOR", (0, 0), (-1, -1), INK),
        ("FONT", (0, 0), (-1, 1), SANS_B, 9),
        ("BACKGROUND", (0, 0), (-1, 1), TINT),
        ("TEXTCOLOR", (0, 0), (-1, 1), NAVY),
        ("ALIGN", (1, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("SPAN", (0, 0), (0, 1)),
        ("SPAN", (1, 0), (3, 0)),
        ("SPAN", (4, 0), (6, 0)),
        ("SPAN", (7, 0), (9, 0)),
        ("SPAN", (10, 0), (12, 0)),
        ("SPAN", (13, 0), (15, 0)),
        ("GRID", (0, 0), (-1, -1), 0.5, LINE),
        ("BOX", (0, 0), (-1, -1), 1, RULE),
        ("TOPPADDING", (0, 0), (-1, -1), 2.6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.6),
        # The max columns are reference, not marks: set in grey.
        ("TEXTCOLOR", (1, 2), (3, first_summary - 1), MUTED),
        ("TEXTCOLOR", (13, 2), (13, first_summary - 1), MUTED),
        # Each term's Total, and the annual Total and %, in bold.
        ("FONT", (6, 2), (6, last), SANS_B, 9),
        ("FONT", (9, 2), (9, last), SANS_B, 9),
        ("FONT", (12, 2), (12, last), SANS_B, 9),
        ("FONT", (14, 2), (15, last), SANS_B, 9),
        # Summary rows.
        ("LINEABOVE", (0, first_summary), (-1, first_summary), 1.2, RULE),
        ("BACKGROUND", (0, first_summary), (-1, last), BAND),
        ("FONT", (0, first_summary), (0, last), SANS_B, 9),
    ]
    for r in range(first_summary, last + 1):
        # Summary figures sit in each block's Total cell.
        for start in (4, 7, 10):
            commands.append(("SPAN", (start, r), (start + 2, r)))
        commands.append(("SPAN", (1, r), (3, r)))
    # Annual block: totals and conduct show Max and Total; % and position span.
    commands += [
        ("SPAN", (13, first_summary + 1), (15, first_summary + 1)),
        ("SPAN", (13, first_summary + 2), (15, first_summary + 2)),
    ]
    for i in range(2, first_summary):
        if i % 2 == 1:
            commands.append(("BACKGROUND", (0, i), (-1, i), BAND))
    table.setStyle(TableStyle(commands))
    return table, pct(annual_total, annual_max)


def remarks_and_decision(annual_pct):
    remark_rows = [[Paragraph("Class teacher's remarks", SECTION), ""]]
    for name, text in zip(TERM_NAMES, REMARKS):
        remark_rows.append([Paragraph(name, CELL_B), Paragraph(text, P)])
    remarks = Table(remark_rows, colWidths=[22 * mm, CW * 0.58 - 22 * mm])
    remarks.setStyle(TableStyle([
        ("SPAN", (0, 0), (1, 0)),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, -2), 0.5, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))

    promoted = annual_pct >= PROMOTION_MARK
    decision = [
        [Paragraph("End-of-year decision", SECTION)],
        [Paragraph(
            f"<b>{'PROMOTED' if promoted else 'NOT PROMOTED'}</b>"
            f"{' to Primary 6' if promoted else ''}",
            style("decision", fontSize=12, leading=15,
                  textColor=NAVY if promoted else INK))],
        [Paragraph(
            f"Annual average {annual_pct:.1f}%. A learner is promoted with an "
            f"annual average of {PROMOTION_MARK}% or more.", P_MUTED)],
        [Paragraph(f"<b>Head teacher:</b> {HEAD_REMARK}", P)],
    ]
    box = Table(decision, colWidths=[CW * 0.38])
    box.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 1, RULE),
        ("BACKGROUND", (0, 0), (-1, -1), TINT),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))

    outer = Table([[remarks, box]], colWidths=[CW * 0.6, CW * 0.4])
    outer.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("ALIGN", (1, 0), (1, 0), "RIGHT"),
    ]))
    return outer


def signatures():
    labels = ["Class teacher", "Head teacher (and school stamp)", "Parent / guardian"]
    # A line to sign on, with its label under it. A blank spacer column keeps
    # the three lines apart.
    gap = 12 * mm
    line_w = (CW - 2 * gap) / 3
    cells = [[Paragraph(labels[0], P_MUTED), "", Paragraph(labels[1], P_MUTED), "",
              Paragraph(labels[2], P_MUTED)]]
    table = Table(cells, colWidths=[line_w, gap, line_w, gap, line_w])
    table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEABOVE", (0, 0), (0, 0), 0.8, RULE),
        ("LINEABOVE", (2, 0), (2, 0), 0.8, RULE),
        ("LINEABOVE", (4, 0), (4, 0), 0.8, RULE),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
    ]))
    return table


def key():
    return Paragraph(
        "<b>Key.</b> CAT: continuous assessment tests, quizzes and assignments "
        "during the term. Exam: the end-of-term examination. Each subject's "
        "maximum is its weight. Conduct is the term's discipline score, "
        "starting at 40.",
        P_SMALL,
    )


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont(SANS, 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(
        MARGIN, 8 * mm,
        "SAMPLE - the student and all marks are made up. "
        "Prepared with Prime School Hub.",
    )
    canvas.restoreState()


def build():
    doc = SimpleDocTemplate(
        OUT, pagesize=PAGE,
        leftMargin=MARGIN, rightMargin=MARGIN, topMargin=11 * mm, bottomMargin=13 * mm,
        title=f"Report card - {STUDENT['Name']} - {YEAR}",
        author="Prime School Hub", subject="Sample student report card",
    )
    marks, annual_pct = marks_table()
    story = [
        header(), Spacer(1, 4 * mm),
        student_strip(), Spacer(1, 4 * mm),
        marks, Spacer(1, 2.5 * mm),
        key(), Spacer(1, 4 * mm),
        remarks_and_decision(annual_pct), Spacer(1, 12 * mm),
        signatures(),
    ]
    doc.build(story, onFirstPage=footer, onLaterPages=footer)


if __name__ == "__main__":
    build()
