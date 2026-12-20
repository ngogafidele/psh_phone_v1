"""Prime School Hub - Rules for importing student lists (PDF).

Run:  python student-import-rules.py Prime-School-Hub-Student-Import-Rules.pdf
Needs reportlab and svglib, as user-guide.py does. The logos are read from
public/images.

For the people who prepare a school's student list for import: school
administrators and secretaries who fill in the file, and the System Monitors
who import it. It says what the file must hold, what stops it, and what
happens to each row.

The rules follow the code as read on 2026-12-10: lib/excel/student-import.ts
(columns, their other names, the header row, cells, duplicates in the file),
lib/excel/read.ts (the file itself, dates), lib/schemas/students.ts (what each
value may be) and app/schools/[schoolId]/(workspace)/students/import/actions.ts
(errors and warnings, already-registered students, importing into a class).
When one of those changes, change this too.
"""
import re
import sys
import tempfile
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate, CondPageBreak, Frame, KeepTogether, NextPageTemplate, PageBreak,
    PageTemplate, Paragraph, Spacer, Table, TableStyle,
)
from svglib.svglib import svg2rlg

OUT = sys.argv[1] if len(sys.argv) > 1 else "Prime-School-Hub-Student-Import-Rules.pdf"
DOC_TITLE = "Rules for importing student lists"

HERE = Path(__file__).resolve().parent
IMAGES = HERE.parent / "public" / "images"
APP = "Prime School Hub"
COMPANY = "Prime Systems Hub"
ADDRESS = "Kigali, Kacyiru"
PHONE = "0784367938"
EDITION = "December 2026"

# Inked for paper, as the other documents are: black body text, a dark grey
# that still prints solid, nothing under 9pt.
NAVY = colors.HexColor("#1F3A5F")
TINT = colors.HexColor("#EEF2F7")
AMBER_TINT = colors.HexColor("#FDF6E3")
AMBER = colors.HexColor("#8A5A00")
INK = colors.HexColor("#000000")
MUTED = colors.HexColor("#374151")
LINE = colors.HexColor("#6B7280")

W, H = A4
LM = RM = 20 * mm
TM, BM = 18 * mm, 20 * mm
CW = W - LM - RM

SANS, SANS_B = "Helvetica", "Helvetica-Bold"

body = ParagraphStyle("body", fontName=SANS, fontSize=10, leading=14, textColor=INK,
                      alignment=TA_LEFT, spaceAfter=6)
lead = ParagraphStyle("lead", parent=body, fontSize=11, leading=15.5, textColor=MUTED,
                      spaceAfter=10)
title_style = ParagraphStyle("title", fontName=SANS_B, fontSize=22, leading=26,
                             textColor=NAVY, spaceAfter=6)
eyebrow = ParagraphStyle("eyebrow", fontName=SANS_B, fontSize=9.5, leading=12,
                         textColor=MUTED, spaceAfter=2)
section_style = ParagraphStyle("section", fontName=SANS_B, fontSize=13, leading=16,
                               textColor=NAVY, spaceBefore=12, spaceAfter=5)
item = ParagraphStyle("item", parent=body, spaceAfter=3)
cell = ParagraphStyle("cell", fontName=SANS, fontSize=9, leading=12, textColor=INK)
head_cell = ParagraphStyle("headcell", parent=cell, fontName=SANS_B, textColor=colors.white)
sample_cell = ParagraphStyle("samplecell", parent=cell, fontName="Courier", fontSize=9)


# ---------------------------------------------------------------------------
# Building blocks (as in report-cards-explained.py)
# ---------------------------------------------------------------------------

def P(text, style=body):
    return Paragraph(text, style)


def para(*texts):
    return [P(t) for t in texts]


def chapter(number, title, intro):
    return [CondPageBreak(80 * mm), Spacer(1, 8 * mm), P(f"PART {number}", eyebrow),
            P(title, title_style), P(intro, lead)]


def sec(title):
    return [CondPageBreak(45 * mm), P(title, section_style)]


def bullets(items):
    style = ParagraphStyle("b", parent=item, leftIndent=10, firstLineIndent=-10)
    return [P(f"&bull;&nbsp; {t}", style) for t in items] + [Spacer(1, 3)]


def steps(items):
    rows = [[P(f"<b>{i}</b>", ParagraphStyle("n", parent=item, textColor=NAVY)), P(t, item)]
            for i, t in enumerate(items, 1)]
    t = Table(rows, colWidths=[8 * mm, CW - 8 * mm], hAlign="LEFT")
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("LEFTPADDING", (0, 0), (-1, -1), 0),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                           ("TOPPADDING", (0, 0), (-1, -1), 0),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 2)]))
    return [t, Spacer(1, 4)]


def note(text, label="Note", warn=False):
    tint, edge = (AMBER_TINT, AMBER) if warn else (TINT, NAVY)
    box = Table([[P(f"<b>{label}.</b> {text}", ParagraphStyle(
        "note", parent=body, fontSize=9.5, leading=13.5, spaceAfter=0))]], colWidths=[CW])
    box.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), tint),
                             ("LINEBEFORE", (0, 0), (0, -1), 2.5, edge),
                             ("LEFTPADDING", (0, 0), (-1, -1), 8),
                             ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                             ("TOPPADDING", (0, 0), (-1, -1), 6),
                             ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    return [Spacer(1, 2), box, Spacer(1, 8)]


def table(headers, rows, widths=None, keep=True, style=cell):
    data = [[P(h, head_cell) for h in headers]] + [[P(t, style) for t in r] for r in rows]
    widths = [w * CW for w in widths] if widths else [CW / len(headers)] * len(headers)
    t = Table(data, colWidths=widths, repeatRows=1, hAlign="LEFT")
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), NAVY),
                           ("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, TINT]),
                           ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
                           ("LEFTPADDING", (0, 0), (-1, -1), 5),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                           ("TOPPADDING", (0, 0), (-1, -1), 4),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]))
    return [KeepTogether([t]) if keep else t, Spacer(1, 8)]


def logo(filename, size):
    """An SVG logo trimmed to its artwork and scaled into a `size` square."""
    svg = (IMAGES / filename).read_text(encoding="utf-8")
    svg = re.sub(r'<rect width="512" height="512"[^>]*/>', "", svg, count=1)
    with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False,
                                     encoding="utf-8") as tmp:
        tmp.write(svg)
    drawing = svg2rlg(tmp.name)
    Path(tmp.name).unlink()
    x0, y0, x1, y1 = drawing.getBounds()
    scale = size / max(x1 - x0, y1 - y0)
    drawing.translate(-x0 * scale, -y0 * scale)
    drawing.scale(scale, scale)
    drawing.width, drawing.height = (x1 - x0) * scale, (y1 - y0) * scale
    return drawing


def b(label):
    """A button, column or heading as written in the app or the file."""
    return f"<b>{label}</b>"


# ---------------------------------------------------------------------------
# Content
# ---------------------------------------------------------------------------

def cover():
    size = 24 * mm
    marks = Table([[logo("prime-school-hub-logo.svg", size), "",
                    logo("prime-systems-hub-logo.svg", size)]],
                  colWidths=[size, CW - 2 * size, size])
    marks.setStyle(TableStyle([("ALIGN", (-1, 0), (-1, 0), "RIGHT"),
                               ("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
    return [
        marks,
        Spacer(1, 62 * mm),
        P(APP.upper(), ParagraphStyle("ce", parent=eyebrow, fontSize=12, leading=15)),
        P("Rules for importing<br/>student lists", ParagraphStyle(
            "ct", parent=title_style, fontSize=34, leading=40, spaceAfter=10)),
        P("How to prepare an Excel list of students so it imports the first time: what "
          "the file must hold, what stops it, and what happens to each row.",
          ParagraphStyle("cs", parent=lead, fontSize=14, leading=19)),
        Spacer(1, 6),
        P("For the school staff who prepare student lists, and the System Monitors who "
          "import them", lead),
        Spacer(1, 62 * mm),
        P(f"<b>{COMPANY}</b>&nbsp;&nbsp;·&nbsp;&nbsp;{ADDRESS}&nbsp;&nbsp;·&nbsp;&nbsp;"
          f"Tel {PHONE}", ParagraphStyle("cf", parent=body, textColor=MUTED)),
        P(f"Edition: {EDITION}", ParagraphStyle("cf2", parent=body, textColor=MUTED)),
        NextPageTemplate("main"),
    ]


def overview():
    s = [PageBreak(), P("IN SHORT", eyebrow), P("From a list to registered students",
                                                  title_style),
         P(f"A whole list of students can be registered at once from an Excel file, "
           f"instead of adding them one by one. Importing is done by {COMPANY}'s System "
           f"Monitors; the school prepares the list.", lead)]
    s += steps([
        f"{b('Get the template.')} The System Monitor downloads it from the import "
        "window and sends it to the school. A school's own list can be used too, if "
        "its columns follow Part 2.",
        f"{b('Fill it in.')} One student per row. Only the {b('Name')} is required.",
        f"{b('Send it back.')} The System Monitor opens it in the app, which checks "
        "every row and shows what would happen. Nothing is saved yet.",
        f"{b('Fix and import.')} If any row has a problem, the file is fixed and checked "
        "again. When every row is right, the students are imported, each with a new "
        "Student ID.",
    ])
    s += sec("Four rules worth knowing first")
    s += bullets([
        "<b>Only the Name is required.</b> Every other column may be missing from the "
        "file, or blank in a row.",
        "<b>All or nothing.</b> If one row has a problem, no student in the file is "
        "imported. The app lists every problem with its row number, so the whole file "
        "can be fixed in one go.",
        "<b>Never add Student IDs.</b> The app gives every student an ID when the file "
        "is imported, in the order of the rows. An ID column in the file is ignored.",
        "<b>The same student once.</b> A student who appears twice in the file stops "
        "the import (Part 3). A student already registered is flagged, not stopped "
        "(Part 4).",
    ])
    return s


def file_part():
    s = chapter(1, "The file", "What kind of file the app reads, and how it finds the "
                "list inside it.")
    s += table(["Rule", "Details"], [
        ["Excel (.xlsx) only",
         "An older .xls file or a CSV is refused. Open it in Excel and choose "
         "File, Save As, Excel Workbook (.xlsx)."],
        ["At most 1,000 students",
         "A bigger list is split into several files, imported one after the other."],
        ["At most 2 MB", "A list of 1,000 students is usually about 100 KB."],
        ["One student per row",
         "Empty rows are skipped, wherever they are. Do not leave an example row: it "
         "would be imported as a student."],
    ], widths=[0.3, 0.7])
    s += sec("How the app finds the list")
    s += bullets([
        "It reads the <b>first sheet that has a Name column</b>. Other sheets, such as "
        "the template's Instructions, are left alone.",
        "The <b>header row</b> (the row of column names) may be anywhere in the first "
        "10 rows, so a title such as the school's name or \"Senior 1 A, 2026\" above the "
        "list is fine. Every row below the header is read as a student.",
        "<b>Column order does not matter</b>, and a column can be left out entirely.",
        "Column names are matched <b>ignoring capitals, spaces and punctuation</b>: "
        "\"Parent 1 phone\", \"PARENT 1 PHONE\" and \"Parent-1 Phone\" are the same. "
        "Some columns have other accepted names, given in Part 2.",
        "A column the app does not know (for example \"Religion\" or \"No.\") is "
        "skipped, and the check lists it under \"Columns not imported\".",
        "If two columns have the same name, only the first is read.",
    ])
    s += note("Lists made with an old template, with separate First name and Last name "
              "columns, are not accepted: there is no Name column. Copy the students "
              "into the current template, with the whole name in one cell.",
              label="Old lists", warn=True)
    return s


def columns_part():
    s = chapter(2, "The columns", "What each column means and what may be written in "
                "it. Only the Name is required; every other cell may be left blank.")
    s += table(["Column", "Also accepted as", "What to write"], [
        [f"{b('Name')} (required)", "Names, Full name, Student name, Student names",
         "The whole name, <b>surname first</b>, for example Mugisha Jean Paul. Up to 150 "
         "characters; extra spaces are removed."],
        [b("Gender"), "Sex", "Male or Female. M, F, Boy and Girl are understood too. "
         "Blank: no gender recorded."],
        [b("Date of birth"), "DOB, Birth date",
         "A date (see below). Blank: no date of birth recorded."],
        [b("Admission date"), "Admitted, Date of admission",
         "A date. Blank: the day of the import."],
        [b("Status"), "", "Active, Inactive, Graduated or Transferred. Blank: Active."],
        [b("Phone"), "Phone number, Student phone", "The student's own number, if any."],
        [b("Email"), "Email address, Student email",
         "The student's email, if any. It must be a real email address."],
        [b("Parent 1"), "Parent 1 name",
         "The parent or guardian the school contacts. Up to 120 characters."],
        [b("Parent 1 phone"), "Parent 1 phone number",
         "The number the school texts and calls: a Rwandan mobile, for example "
         "0788123456 (see below)."],
        [b("Parent 2"), "Parent 2 name", "A second parent or guardian."],
        [b("Parent 2 phone"), "Parent 2 phone number",
         "Kept on the student's record; never texted."],
        [f"{b('District')}, {b('Sector')}, {b('Cell')}, {b('Village')}",
         "Umudugudu (for Village)",
         "Where the student lives, written as the school writes it, for example Gasabo, "
         "Kacyiru. Up to 80 characters each."],
    ], widths=[0.22, 0.26, 0.52], keep=False)

    s += sec("Writing dates")
    s += para("A date can be an Excel date cell, or typed as text in one of these ways:")
    s += table(["Written as", "Read as"], [
        ["05/06/2014, 5/6/2014, 05.06.2014 or 05-06-2014", "5 June 2014 (day first)"],
        ["2014-06-05", "5 June 2014"],
    ], widths=[0.6, 0.4], style=sample_cell)
    s += para("A date that does not exist, such as 31/02/2014, is a problem that stops "
              "the file. It is never moved to another day.")

    s += sec("Writing phone numbers")
    s += bullets([
        "Write Rwandan mobiles as 07XXXXXXXX, for example 0788123456. Format the column "
        "as Text in Excel (the template already does), or Excel removes the leading 0.",
        "If Excel has already removed it (788123456), the app puts it back.",
        "<b>A blank or wrong Parent 1 phone does not stop the import.</b> The student "
        "is imported with the number as written, and the check shows a warning: SMS "
        "cannot reach that parent until the number is corrected on the student's "
        "profile.",
    ])
    s += note("Expelled cannot be written in Status. A student is expelled only by a "
              "discipline decision taken in the app.")
    return s


def checks_part():
    s = chapter(3, "What stops the import, and what only warns",
                "Every row is checked before anything is saved. A problem stops the "
                "whole file; a warning does not.")
    s += sec("Problems: nothing is imported until they are fixed")
    s += table(["Problem", "How to fix it"], [
        ["The file is not .xlsx, is larger than 2 MB, or has more than 1,000 students",
         "Save it as .xlsx, or split it into smaller files (Part 1)."],
        ["No sheet has a Name column", "Add a Name column, or copy the list into the "
                                       "template."],
        ["The sheet has column names but no students", "Fill in the rows."],
        ["A row has details but no name", "Write the name, or delete the row."],
        ["A date that is not a date, or does not exist", "Write it as DD/MM/YYYY."],
        ["A gender other than Male or Female", "Write Male or Female, or leave it "
                                               "blank."],
        ["A status other than Active, Inactive, Graduated or Transferred",
         "Write one of the four, or leave it blank for Active."],
        ["An email that is not an email address", "Correct it, or leave it blank."],
        ["A value too long (a name over 150 characters, Parent 1 over 120, an address "
         "over 80, a phone over 30)", "Shorten it."],
        ["The same student twice in the file", "Delete one of the two rows (see "
                                               "below)."],
        ["Importing into a class: a row matches more than one registered student",
         "Remove the row and place the right student from the class page with "
         f"{b('Enrol student')} (Part 4)."],
    ], widths=[0.55, 0.45], keep=False)

    s += sec("The same student twice in the file")
    s += para("Two rows are the same student when they have the same name "
              "<b>and</b> the same date of birth. Capitals and extra spaces in the name "
              "do not count. Two rows with the same name and <b>no</b> date of birth "
              "are also taken as the same student, because nothing tells them apart.")
    s += note("Twins or two students with the same name: give each their date of "
              "birth, and the rows are no longer taken as one student.", label="Tip")

    s += sec("Warnings: the student is imported anyway")
    s += table(["Warning", "What it means"], [
        ["Parent 1 phone is empty, or not a Rwandan mobile",
         "The student is imported; SMS cannot reach their parent until the number is "
         "added or corrected on the student's profile."],
        ["The student looks already registered",
         "Someone with the same name and date of birth is already in the school. On "
         "the Students List the row is still registered as a <b>new</b> student, so "
         "check it is not the same person (Part 4)."],
        ["The class goes over its capacity",
         "Importing into a class is allowed above its capacity; the check says by how "
         "much."],
    ], widths=[0.4, 0.6])
    return s


def where_part():
    s = chapter(4, "Two ways to import",
                "The same file can register students with no class, or register them "
                "straight into a class.")
    s += table(["", "From the Students List", "From a class page"], [
        ["Who is imported",
         "Every row becomes a new student, with no class.",
         "New students are registered and placed in the class."],
        ["A student already registered (same name and date of birth)",
         "Registered again as a new student, with a warning. Remove the row if it is "
         "the same person.",
         "Not registered again: moved into this class, keeping their Student ID and "
         "details. Their other class this year is ended, and its history kept."],
        ["Already in this class", "", "Skipped, with a warning: nothing to do."],
        ["Matches several registered students", "",
         "A problem: the app cannot tell which one is meant."],
    ], widths=[0.28, 0.33, 0.39])
    s += para("Matching uses the same rule as duplicates in the file: the same name "
              "(capitals and extra spaces ignored) and the same date of birth. A row "
              "with no date of birth matches only a registered student who has none "
              "either. Deleted students are never matched.")
    s += note("Importing into a class does not change an already-registered student's "
              "details, even when the file has different ones. Change them on the "
              "student's profile.")
    return s


def after_part():
    s = chapter(5, "Importing, and after", "What the System Monitor does, and what the "
                "school sees afterwards.")
    s += steps([
        f"On the {b('Students List')}, or on a class page, click "
        f"{b('Import from Excel')}. {b('Download the template')} is in the same window.",
        f"Choose the file and click {b('Check file')}. The app reads it, lists any "
        "problems and warnings by row, and shows the first students as they will be "
        "imported. Nothing is saved.",
        f"When there are no problems, click {b('Import')} (it says how many students). "
        "The file is checked again from the start, and every student is saved at once.",
    ])
    s += sec("Student IDs")
    s += bullets([
        "Every new student gets an ID made of the school's prefix, the current school "
        "year and a number, for example KHA20260001.",
        "Numbers follow the order of the rows, continuing from the last ID the school "
        "has issued.",
        "IDs cannot be chosen, changed or reused.",
    ])
    s += note("An import cannot be undone in one step. Read the check's list before "
              "clicking Import: wrong students would have to be removed one by one.",
              label="Before importing", warn=True)
    return s


def checklist_part():
    s = chapter(6, "Checklist before sending a list", "Five minutes here saves a round "
                "trip.")
    s += steps([
        "The file is saved as .xlsx, with at most 1,000 students.",
        "There is a Name column, and every student has a name, surname first.",
        "There is no example row and no Student ID column.",
        "Dates are real dates, written day first (DD/MM/YYYY).",
        "Gender is Male or Female, and Status (if used) Active, Inactive, Graduated or "
        "Transferred, or blank.",
        "No student is listed twice. Students with the same name have their dates of "
        "birth.",
        "Parent 1 phones are Rwandan mobiles written as 07XXXXXXXX, so the school can "
        "text parents from the first day.",
        "For a class: the file holds only that class's students.",
    ])
    s += para(f"Questions: {COMPANY}, Tel {PHONE}.")
    return s


def story():
    s = cover()
    s += overview()
    s += file_part()
    s += columns_part()
    s += checks_part()
    s += where_part()
    s += after_part()
    s += checklist_part()
    return s


# ---------------------------------------------------------------------------
# Page furniture and build
# ---------------------------------------------------------------------------

TOTAL = [0]


def furniture(c, doc):
    c.saveState()
    c.setStrokeColor(LINE)
    c.setLineWidth(0.6)
    c.line(LM, 14 * mm, W - RM, 14 * mm)
    c.setFont(SANS, 9)
    c.setFillColor(MUTED)
    c.drawString(LM, 10 * mm, f"{DOC_TITLE}  ·  {APP}  ·  {COMPANY}  ·  Tel {PHONE}")
    c.drawRightString(W - RM, 10 * mm, f"Page {doc.page} of {TOTAL[0] or '?'}")
    c.restoreState()


def build(path):
    doc = BaseDocTemplate(path, pagesize=A4, leftMargin=LM, rightMargin=RM, topMargin=TM,
                          bottomMargin=BM, title=f"{APP} - {DOC_TITLE}", author=COMPANY,
                          subject=DOC_TITLE, creator=COMPANY)
    frame = Frame(LM, BM, CW, H - TM - BM, leftPadding=0, rightPadding=0,
                  topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate("cover", frames=[frame]),
                          PageTemplate("main", frames=[frame], onPage=furniture)])
    doc.build(story())
    return doc.page


# Built twice: the first pass counts the pages for "Page x of y".
TOTAL[0] = build(OUT)
TOTAL[0] = build(OUT)
print("pages:", TOTAL[0])
