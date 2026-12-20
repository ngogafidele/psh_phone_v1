"""Prime School Hub - sample SMS (PDF).

Run:  python sample-sms.py Sample-SMS.pdf
Needs reportlab.

Built from Sample-SMS.md beside it, so the two never disagree: edit the
Markdown, then run this again. Only the Markdown it uses is understood:
"#" and "##" headings, paragraphs, "- " bullets, ```text blocks and `code`.
"""
import os
import re
import sys
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle,
)

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, "Sample-SMS.md")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "Sample-SMS.pdf")

# Inked for paper, as in the other documents and lib/pdf/print-style.ts.
NAVY = colors.HexColor("#1F3A5F")
TINT = colors.HexColor("#EEF2F7")
INK = colors.HexColor("#000000")
MUTED = colors.HexColor("#374151")
LINE = colors.HexColor("#9CA3AF")

MARGIN = 18 * mm
CW = A4[0] - 2 * MARGIN
SANS, SANS_B, MONO = "Helvetica", "Helvetica-Bold", "Courier"

TITLE = ParagraphStyle("title", fontName=SANS_B, fontSize=20, leading=24,
                       textColor=NAVY, spaceAfter=8)
H2 = ParagraphStyle("h2", fontName=SANS_B, fontSize=13, leading=16,
                    textColor=NAVY, spaceBefore=12, spaceAfter=5)
BODY = ParagraphStyle("body", fontName=SANS, fontSize=10, leading=14,
                      textColor=INK, spaceAfter=5)
NOTE = ParagraphStyle("note", parent=BODY, textColor=MUTED, fontSize=9.5)
BULLET = ParagraphStyle("bullet", parent=BODY, leftIndent=12, bulletIndent=2)
SMS = ParagraphStyle("sms", fontName=MONO, fontSize=9.5, leading=13,
                     textColor=INK)


def inline(text):
    """Markdown `code` to a monospaced run; everything else escaped."""
    parts = re.split(r"`([^`]*)`", text)
    return "".join(
        f'<font name="{MONO}">{escape(p)}</font>' if i % 2 else escape(p)
        for i, p in enumerate(parts)
    )


def sms_box(lines):
    """A text as the phone shows it: one line per line, in a tinted box."""
    body = "<br/>".join(escape(line) for line in lines)
    box = Table([[Paragraph(body, SMS)]], colWidths=[CW])
    box.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), TINT),
        ("BOX", (0, 0), (-1, -1), 0.6, LINE),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    return [box, Spacer(1, 6)]


def build():
    with open(SOURCE, encoding="utf-8") as f:
        lines = f.read().splitlines()

    story, section = [], []

    def close_section():
        # A heading stays on the page with its text and its SMS.
        if section:
            story.append(KeepTogether(list(section)))
            section.clear()

    i = 0
    while i < len(lines):
        line = lines[i]

        if line.startswith("```"):
            block = []
            i += 1
            while i < len(lines) and not lines[i].startswith("```"):
                block.append(lines[i])
                i += 1
            section.extend(sms_box(block))
        elif line.startswith("## "):
            close_section()
            section.append(Paragraph(inline(line[3:]), H2))
        elif line.startswith("# "):
            story.append(Paragraph(inline(line[2:]), TITLE))
        elif line.startswith("- "):
            section.append(Paragraph(inline(line[2:]), BULLET, bulletText="•"))
        elif line.strip():
            text = line.strip()
            # The character and SMS counts are a note, not body text.
            style = NOTE if re.match(r"^\d+ characters", text) else BODY
            (section if section else story).append(Paragraph(inline(text), style))
        i += 1

    close_section()
    return story


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont(SANS, 8)
    canvas.setFillColor(MUTED)
    canvas.drawString(MARGIN, 10 * mm, "Prime School Hub - Sample SMS")
    canvas.drawRightString(A4[0] - MARGIN, 10 * mm, f"Page {doc.page}")
    canvas.restoreState()


doc = SimpleDocTemplate(
    OUT, pagesize=A4, leftMargin=MARGIN, rightMargin=MARGIN,
    topMargin=MARGIN, bottomMargin=18 * mm,
    title="Sample SMS", author="Prime Systems Hub",
)
doc.build(build(), onFirstPage=footer, onLaterPages=footer)
print(f"Wrote {OUT}")
