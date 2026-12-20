"""Prime School Hub - How report cards are made (PDF).

Run:  python report-cards-explained.py Prime-School-Hub-How-Report-Cards-Are-Made.pdf
      python report-cards-explained.py --tvet Prime-School-Hub-How-Assessment-Reports-Are-Made.pdf
Needs reportlab, svglib and Pillow, as user-guide.py does. The logos are read
from public/images, the pictures from manual-screenshots/.

For the school staff who prepare report cards: administrators, the DOS, head
teachers and teachers. It explains where every figure on a card comes from.

The rules follow the code as read on 2026-12-09: lib/marks.ts (a subject's
result, the term, positions), lib/report-cards.ts (term and annual cards),
lib/queries/marks.ts (who is in a class in a term, which subjects count),
lib/queries/report-cards.ts (conduct, who gets a card),
lib/queries/report-notes.ts (who writes what) and lib/pdf/report-card.ts (what
is printed). When one of those changes, change this too. Brought up to date
2026-12-16: the card's foot no longer prints when it was printed, and the last
term's Remarks page notes that its card is the annual one.

--tvet builds the TVET edition (2026-12-09): how a TVET level's learner's
assessment report is made, following lib/marks.ts (the TVET part: a module's
term mark, the term, the year, pass lines and C / NYC), lib/tvet-report.ts
and lib/pdf/tvet-report.ts. Brought up to date 2026-12-16: the annual % to one
decimal, the deliberation warning, the School Manager's name and comment from
the results (suggestedManagerComment), numeric dates, no "Printed" line, and
the trainer's comments row left off when empty.
"""
import re
import sys
import tempfile
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate, CondPageBreak, Frame, Image, KeepTogether, NextPageTemplate,
    PageBreak, PageTemplate, Paragraph, Spacer, Table, TableStyle,
)
from svglib.svglib import svg2rlg

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
TVET = "--tvet" in sys.argv
OUT = ARGS[0] if ARGS else ("Prime-School-Hub-How-Assessment-Reports-Are-Made.pdf" if TVET
                            else "Prime-School-Hub-How-Report-Cards-Are-Made.pdf")
DOC_TITLE = "How assessment reports are made" if TVET else "How report cards are made"

HERE = Path(__file__).resolve().parent
IMAGES = HERE.parent / "public" / "images"
SHOTS = HERE / "manual-screenshots"
APP = "Prime School Hub"
COMPANY = "Prime Systems Hub"
ADDRESS = "Kigali, Kacyiru"
PHONE = "0784367938"
EDITION = "December 2026"

# Inked for paper, as the user guide and the app's own PDFs are: black body
# text, a dark grey that still prints solid, nothing under 9pt.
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
sub_style = ParagraphStyle("sub", fontName=SANS_B, fontSize=10.5, leading=13.5,
                           textColor=INK, spaceBefore=6, spaceAfter=3)
item = ParagraphStyle("item", parent=body, spaceAfter=3)
cell = ParagraphStyle("cell", fontName=SANS, fontSize=9, leading=12, textColor=INK)
cell_r = ParagraphStyle("cellr", parent=cell, alignment=2)
head_cell = ParagraphStyle("headcell", parent=cell, fontName=SANS_B, textColor=colors.white)
caption = ParagraphStyle("caption", fontName=SANS, fontSize=9, leading=11.5,
                         textColor=MUTED, alignment=TA_CENTER)
formula = ParagraphStyle("formula", parent=body, fontSize=10, leading=15,
                         leftIndent=10, spaceAfter=0)


# ---------------------------------------------------------------------------
# Building blocks
# ---------------------------------------------------------------------------

def P(text, style=body):
    return Paragraph(text, style)


def para(*texts):
    return [P(t) for t in texts]


def chapter(number, title, intro):
    """A numbered part of the document: on the same page when there is room for
    its opening, so short parts do not leave half-empty pages."""
    return [CondPageBreak(80 * mm), Spacer(1, 10 * mm), P(f"PART {number}", eyebrow),
            P(title, title_style), P(intro, lead)]


def sec(title):
    return [CondPageBreak(45 * mm), P(title, section_style)]


def sub(title):
    return [CondPageBreak(30 * mm), P(title, sub_style)]


def bullets(items):
    out = [P(f"&bull;&nbsp; {t}", ParagraphStyle("b", parent=item, leftIndent=10,
                                                firstLineIndent=-10)) for t in items]
    return out + [Spacer(1, 3)]


def steps(items):
    rows = []
    for i, text in enumerate(items, 1):
        rows.append([P(f"<b>{i}</b>", ParagraphStyle("n", parent=item, textColor=NAVY)),
                     P(text, item)])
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
        "note", parent=body, fontSize=9.5, leading=13.5, spaceAfter=0))]],
        colWidths=[CW])
    box.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), tint),
                             ("LINEBEFORE", (0, 0), (0, -1), 2.5, edge),
                             ("LEFTPADDING", (0, 0), (-1, -1), 8),
                             ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                             ("TOPPADDING", (0, 0), (-1, -1), 6),
                             ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    return [Spacer(1, 2), box, Spacer(1, 8)]


def worked(lines, label="Example"):
    """A worked calculation in a tinted box, one line per step."""
    content = [P(f"<b>{label}</b>", ParagraphStyle("wl", parent=body, textColor=NAVY,
                                                   spaceAfter=3))]
    content += [P(line, formula) for line in lines]
    box = Table([[content]], colWidths=[CW])
    box.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), TINT),
                             ("LEFTPADDING", (0, 0), (-1, -1), 10),
                             ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                             ("TOPPADDING", (0, 0), (-1, -1), 7),
                             ("BOTTOMPADDING", (0, 0), (-1, -1), 8)]))
    return [Spacer(1, 2), KeepTogether([box]), Spacer(1, 8)]


def table(headers, rows, widths=None, right=()):
    """A table; columns whose index is in `right` are right-aligned (figures)."""
    def c(text, i):
        return P(text, cell_r if i in right else cell)

    data = [[P(h, head_cell) for h in headers]] + \
           [[c(text, i) for i, text in enumerate(r)] for r in rows]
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
    return [KeepTogether([t]), Spacer(1, 8)]


def shot(name, what, max_height=150 * mm):
    """A saved screenshot with its caption; left out if the file is missing."""
    found = next((SHOTS / f"{name}{ext}" for ext in (".png", ".jpg", ".jpeg")
                  if (SHOTS / f"{name}{ext}").exists()), None)
    if not found:
        return []
    from PIL import Image as PILImage
    with PILImage.open(found) as im:
        w, h = im.size
    scale = min(CW / w, max_height / h)
    pic = Image(str(found), width=w * scale, height=h * scale)
    framed = Table([[pic]], colWidths=[w * scale])
    framed.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.6, LINE),
                                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                                ("TOPPADDING", (0, 0), (-1, -1), 0),
                                ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    return [Spacer(1, 4), KeepTogether([framed, Spacer(1, 3), P(what, caption)]),
            Spacer(1, 10)]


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
    """A button, field or heading as written in the app or on the card."""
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
        # Broken by hand: the TVET title is a word too long for one line.
        P("How assessment<br/>reports are made" if TVET else DOC_TITLE, ParagraphStyle(
            "ct", parent=title_style, fontSize=34, leading=40, spaceAfter=10)),
        P("TVET edition: where every figure on a learner's assessment report comes "
          "from, from the first mark to the printed page." if TVET else
          "Where every figure on a student's report card comes from, from the "
          "first mark to the printed page.", ParagraphStyle(
              "cs", parent=lead, fontSize=14, leading=19)),
        Spacer(1, 6),
        P("For school administrators, Directors of Studies, head teachers and trainers"
          if TVET else
          "For school administrators, Directors of Studies, head teachers and teachers", lead),
        Spacer(1, 66 * mm),
        P(f"<b>{COMPANY}</b>&nbsp;&nbsp;·&nbsp;&nbsp;{ADDRESS}&nbsp;&nbsp;·&nbsp;&nbsp;"
          f"Tel {PHONE}", ParagraphStyle("cf", parent=body, textColor=MUTED)),
        P(f"Edition: {EDITION}", ParagraphStyle("cf2", parent=body, textColor=MUTED)),
        NextPageTemplate("main"),
    ]


def overview():
    s = [PageBreak(), P("IN SHORT", eyebrow), P("From marks to a printed card", title_style),
         P("A report card is not typed. Apart from the remarks, every figure on it is "
           "worked out by the app from the marks teachers enter, at the moment the card "
           "is downloaded.", lead)]
    s += steps([
        f"{b('Subjects.')} Each level has its subjects, each with a maximum: what the "
        "subject is out of in one term.",
        f"{b('Tests and marks.')} For each class, subject and term, teachers add any "
        "number of CATs and one exam, and enter every student's marks.",
        f"{b('Results.')} The app works out each subject's total, the term total, the "
        "percentage and the position in class. Where the school uses Discipline, it "
        "adds the conduct score.",
        f"{b('Words.')} The class teacher types a remark for each student, and the head "
        "teacher a comment. At the end of the year, the head teacher also records the "
        "decision: promoted or not promoted.",
        f"{b('Printing.')} Anyone who can open Studies downloads the cards, a page per "
        "student, for a term or for the whole year.",
    ])
    s += sec("Three things worth knowing first")
    s += bullets([
        "<b>Nothing on a card is stored.</b> The card is worked out again on every "
        "download, from the same marks the Results page uses, so the card and the "
        "Results page always agree. If a mark is wrong, correct it and download again. "
        "There is no old copy to delete.",
        "<b>A dash (—) means \"not available yet\".</b> A figure is printed only when "
        "everything it needs is in. A missing mark leaves a dash, never a guess or a "
        "zero.",
        "<b>A card with figures still missing says so.</b> It is marked "
        "<b>PROVISIONAL: some marks are not entered yet.</b> at the bottom, so it cannot "
        "be mistaken for the final card.",
    ])
    s += sec("Who does what")
    s += table(["Task", "Who"], [
        ["Add and edit subjects and their maximum marks",
         "School administrators and the DOS"],
        ["Add tests and enter marks",
         "School administrators and the DOS, for every subject; a teacher, for the "
         "subjects they teach in that class"],
        ["Class teacher's remarks",
         "The class's own class teacher, the head teacher, the DOS and school "
         "administrators"],
        ["Head teacher's comments and the end-of-year decision",
         "The head teacher, the DOS and school administrators"],
        ["See marks and results, and download report cards",
         "Everyone who can open Studies"],
    ], widths=[0.42, 0.58])
    s += note("A teacher \"teaches a subject in a class\" when they are the subject's "
              "teacher for the whole level this year, or hold a teaching post for that "
              "subject in that class. Staff who have left are no longer counted.")
    return s


def subjects_part():
    s = chapter(1, "Subjects and their maximum marks",
                "What a class is marked in, and how much each subject weighs.")
    s += para(
        "Each level (Primary 4, Senior 2, Level 3 and so on) has its own list of subjects "
        f"on the {b('Studies')} page. Every subject has a {b('Max total marks')}: what it "
        "is out of in one term, CATs and exam together, for example 100 or 60.",
        "That maximum is the subject's <b>weight</b>. A subject out of 100 counts for "
        "twice as much in the term total as one out of 50.")
    s += sec("Which subjects appear on a class's cards")
    s += bullets([
        "Every subject of the class's level that is <b>switched on</b>.",
        "A subject that has been <b>switched off</b> only appears in a term in which it "
        "was already marked for that class. That way, switching off a subject in Term 2 "
        "does not remove it from Term 1's results.",
    ])
    s += note("A student's term total is only worked out when <b>every</b> subject on "
              "the list is complete for them. If a level has a subject the class is not "
              "actually taught, nobody in that class gets a total, percentage or "
              "position. Switch such subjects off.", label="Important", warn=True)
    s += sec("Changing a subject's maximum")
    s += para(
        "When the first test of a term is added to a subject for a class, the app keeps "
        "a copy of the subject's maximum for that class and term. Changing the maximum "
        "later affects only the classes and terms that have no test in that subject yet. "
        "Terms already started keep the maximum they started with, so their results do "
        "not shift.",
        f"If a subject's maximum is not the same in every term of the year, the {b('Max per term')} "
        "column of the annual card shows a dash for it, and the annual maximum adds up "
        "each term's own maximum.")
    return s


def marks_part():
    s = chapter(2, "Tests and marks",
                "How a teacher records a term's work in a subject.")
    s += para(
        "Each class has a mark sheet for every subject in every term. On it, the teacher "
        f"adds the term's tests: any number of {b('CATs')} (continuous assessment: tests, "
        f"quizzes, assignments) and one {b('exam')} (the end-of-term examination).")
    s += bullets([
        "Each test can be out of any number the teacher chooses: a CAT out of 20, "
        "another out of 30, an exam out of 100.",
        "Marks are whole numbers, from 0 up to the test's maximum.",
        "A blank box means \"not entered yet\". It is not the same as 0: a student who "
        "scored nothing should be given 0.",
    ])
    s += shot("studies-mark-sheet", "A subject's mark sheet: CATs, the exam and the totals "
              "worked out as marks are typed", max_height=95 * mm)
    return s


def subject_result_part():
    s = chapter(3, "A subject's result",
                "How a subject's CATs and exam become one mark out of its maximum.")
    s += para(
        "The CATs and the exam each count for <b>half</b> of the subject's maximum. In "
        "a subject out of 100, the CATs give up to 50 and the exam up to 50; in one out "
        "of 60, up to 30 each.")
    s += sec("The calculation")
    s += [P("CAT part&nbsp;&nbsp;= (all CAT marks added up ÷ all CAT maximums added up) "
            "× half the subject's maximum", formula),
          P("Exam part = (exam mark ÷ exam maximum) × half the subject's maximum", formula),
          P("<b>Subject total = CAT part + exam part</b>, out of the subject's maximum",
            formula),
          Spacer(1, 8)]
    s += worked([
        "Mathematics, out of 100. CAT 1: 15 out of 20. CAT 2: 24 out of 30. Exam: 70 out "
        "of 100.",
        "CAT part: (15 + 24) ÷ (20 + 30) = 39 ÷ 50 = 0.78; 0.78 × 50 = <b>39</b>",
        "Exam part: 70 ÷ 100 = 0.70; 0.70 × 50 = <b>35</b>",
        "Subject total: 39 + 35 = <b>74 out of 100</b>",
    ], label="Example 1")
    s += worked([
        "English, out of 60. CAT 1: 12 out of 20. CAT 2: 18 out of 20. Exam: 40 out of 50.",
        "CAT part: (12 + 18) ÷ (20 + 20) = 0.75; 0.75 × 30 = <b>22.5</b>",
        "Exam part: 40 ÷ 50 = 0.80; 0.80 × 30 = <b>24</b>",
        "Subject total: 22.5 + 24 = <b>46.5 out of 60</b>",
    ], label="Example 2")
    s += sec("Points to note")
    s += bullets([
        "<b>The CATs are added up together</b>, not averaged one by one. A CAT out of 40 "
        "therefore counts four times as much as a CAT out of 10. To make two CATs count "
        "equally, give them the same maximum.",
        "<b>Figures are rounded to one decimal place.</b> The total is worked out before "
        "the CAT and exam parts are rounded, so now and then it can differ by 0.1 from "
        "adding up the two parts as printed.",
        "<b>A subject total appears only when it is complete</b>: every test on the "
        "sheet is marked for that student, and the sheet has at least one CAT and the "
        "exam. Until then the card shows what is available: the CAT part as soon as "
        "every CAT is marked, the exam part once the exam is, and a dash for the total.",
    ])
    s += note("The CATs/exam split is 50/50 for every school at present. Each mark sheet "
              "keeps its own copy of the split, so if this ever changes, terms already "
              "marked will stay as they were.")
    return s


def term_part():
    s = chapter(4, "The term: total, percentage, position and conduct",
                "How a student's subjects add up to a term, and where they stand in the "
                "class.")
    s += sec("Term total and percentage")
    s += [P("Term total = all the subject totals added up", formula),
          P("Out of = all the subjects' maximums added up", formula),
          P("<b>Percentage = term total ÷ out of × 100</b>, to one decimal place", formula),
          Spacer(1, 8)]
    s += worked([
        "Mathematics 74 / 100, English 46.5 / 60, Kinyarwanda 52 / 60.",
        "Term total: 74 + 46.5 + 52 = <b>172.5</b>, out of 100 + 60 + 60 = <b>220</b>",
        "Percentage: 172.5 ÷ 220 × 100 = <b>78.4%</b>",
    ])
    s += para("The term total and percentage appear only when the student has a "
              "complete result in <b>every</b> subject. Before that, both are dashes, and "
              "the Results page lists the subjects still missing for that student.")
    s += sec("Position in class")
    s += para(
        "Students are placed by their term <b>percentage</b>, highest first. Students "
        "with the same percentage share a position, and the next position is skipped. "
        "A student without a complete term is not placed (a dash). The position is "
        "printed with the number of students in the class that term, for example "
        "<b>2 / 5</b>.")
    s += table(["Student", "Percentage", "Position on the card"], [
        ["Student A", "81.5%", "1 / 5"],
        ["Student B", "74.0%", "2 / 5"],
        ["Student C", "74.0%", "2 / 5"],
        ["Student D", "66.2%", "4 / 5"],
        ["Student E", "— (a mark missing)", "—"],
    ], widths=[0.34, 0.33, 0.33])
    s += para("The class size (5 here) counts every student who was in the class that "
              "term, including any who are not placed yet.")
    s += sec("Conduct")
    s += para(
        f"When the school uses the Discipline feature, the card has a {b('Conduct (out of 40)')} "
        "row. It is the student's discipline score for the term, exactly as Discipline "
        "shows it: every student starts each term with 40 points, and the points taken "
        "off for that term's violations are subtracted. It never goes below 0.")
    s += bullets([
        "A term that has not started yet shows a dash, not 40.",
        "If Discipline is switched off for the school, there is no conduct row on any "
        "card.",
        "Conduct is not part of the term total or the percentage. It is reported beside "
        "them.",
    ])
    return s


def who_part():
    s = chapter(5, "Who gets a card",
                "Which students a class's cards are printed for.")
    s += para("A term's cards go to every student who was in the class <b>during that "
              "term</b>: enrolled in the class before the term ended, and not moved out "
              "before it began. The cards are in alphabetical order of name.")
    s += table(["Situation", "What happens"], [
        ["Student moved to another class during the term",
         "They were in both classes that term, so they get a card in each, with the "
         "marks each class gave them."],
        ["Student joined the class in Term 2",
         "No Term 1 figures in this class. On the annual card, the Term 1 columns are "
         "dashes, so there is no annual total or annual position."],
        ["Student was expelled from the class",
         "No card for the term of the expulsion or any later term. Their cards for the "
         "terms before the expulsion remain."],
        ["Student was deleted from the school",
         "No card at all."],
    ], widths=[0.36, 0.64])
    return s


def term_vs_annual_part():
    s = chapter(6, "Term cards and the annual card",
                "What each kind of card shows, and how the year is added up.")
    s += sec("A term's card")
    s += para(
        "A term's card shows that term and the terms before it in the same year: the "
        "Term 2 card has Term 1 and Term 2 side by side. Later terms are not printed.")
    s += sec("The annual card")
    s += para(
        f"The annual card ({b('Annual report')}) shows every term of the year and an "
        f"{b('Annual')} column. Choosing the year's last term (usually Term 3) also "
        "gives the annual card: the last term's report is the annual report.")
    s += table(["On the annual card", "How it is worked out"], [
        ["A subject's annual Max", "The subject's maximum in each term, added up"],
        ["A subject's annual Total", "The subject's total in each term, added up. "
         "Shown only when every term is complete for that subject"],
        ["A subject's annual %", "Annual total ÷ annual maximum × 100"],
        ["The year's total", "The three term totals added up, out of the three terms' "
         "maximums added up"],
        ["Annual average (percentage)", "The year's total ÷ its maximum × 100"],
        ["Annual position", "By the annual percentage, ties shared, among everyone who "
         "was in the class in any term of the year"],
        ["Annual conduct", "The terms' conduct scores added up, out of 40 for each term "
         "(120 for three terms), with its percentage"],
    ], widths=[0.34, 0.66])
    s += worked([
        "Term totals: 172.5, 180 and 190.2, each out of 220.",
        "Year's total: 172.5 + 180 + 190.2 = <b>542.7</b>, out of 220 × 3 = <b>660</b>",
        "Annual average: 542.7 ÷ 660 × 100 = <b>82.2%</b>",
        "Conduct: 36 + 40 + 31 = <b>107</b> out of 120 = <b>89.2%</b>",
    ])
    s += note("The annual average comes from the year's total marks. It is not the "
              "average of the three term percentages. The two are the same when every "
              "term has the same maximum, and can differ slightly when they do not.")
    return s


def words_part():
    s = chapter(7, "Remarks, comments and the decision",
                "The words on the card, typed in the app or written by hand.")
    s += para(f"Open a class's {b('Results')} page, then {b('Remarks')}. Choose a term or "
              f"{b('Annual')}, type, and click {b('Save')}.")
    s += table(["On the card", "When", "Written by"], [
        ["Class teacher's remark", "Each term", "The class teacher (or the head "
         "teacher, the DOS or an administrator)"],
        ["Head teacher's comment", "Each term, and for the year",
         "The head teacher, the DOS or an administrator"],
        ["End-of-year decision: Promoted or Not promoted", "The year (annual card)",
         "The head teacher, the DOS or an administrator"],
    ], widths=[0.36, 0.22, 0.42])
    s += bullets([
        "Each remark or comment is one paragraph of at most 160 characters, about two "
        "printed lines.",
        "<b>Anything left blank prints as a ruled line</b> to write on by hand. A "
        "school can type some remarks and handwrite others.",
        "The decision is printed from the class's level: <b>PROMOTED to Primary 6</b> "
        "for a Primary 5 class, <b>NOT PROMOTED: Repeats Primary 5</b>. At the last "
        "level of its kind (Nursery 3, Primary 6, Senior 6, Level 5) it reads "
        "<b>PROMOTED</b> alone.",
        "The annual card also prints the <b>Annual average</b> in the head teacher's "
        "box, above the decision.",
        f"The year's last term prints as the annual card, so its card carries the head "
        f"teacher's comment written under {b('Annual')}. A note on that term's Remarks "
        f"page says so: a head teacher's comment typed for that term is kept but not "
        f"printed. The class teacher's remarks for it print as usual.",
    ])
    return s


def printed_part():
    s = chapter(8, "What the printed card shows",
                "One A4 page per student, top to bottom.")
    s += table(["Part of the card", "What is on it"], [
        ["Heading", "The school's logo (top left) and Rwanda's national emblem (top "
         "right); the school's name, location and contact details from Settings; "
         "STUDENT REPORT CARD; the academic year and the term, or Annual report"],
        ["Student", "Name, Student ID, Class and Gender"],
        ["Marks table", "A row per subject. Max per term: what the Test (CATs), Exam and "
         "Total are out of. Then, for each term, the student's Test, Exam and Total. "
         "On the annual card, the Annual Max, Total and %"],
        ["Summary rows", "Total, Percentage, Position in class and, where the school "
         "uses Discipline, Conduct (out of 40)"],
        ["Key", "A short explanation of Test, Exam, the maximums, conduct and the "
         "dash"],
        ["Remarks", "The class teacher's remark for each term on the card, and the "
         "head teacher's box: the comment, or on the annual card the annual average, the "
         "decision and the comment"],
        ["Signatures", "Lines for the class teacher, the head teacher (and school stamp) "
         "and the parent or guardian"],
        ["Foot of the page", "PROVISIONAL, when figures are missing; nothing otherwise"],
    ], widths=[0.24, 0.76])
    s += shot("studies-report-card", "A printed report card")
    s += sec("When a card is PROVISIONAL")
    s += para("A term's card is provisional while the student's total for <b>that term</b> "
              "cannot be worked out yet. The annual card is provisional while the year's "
              "total cannot. Earlier terms already complete on the card are not affected.")
    return s


def printing_part():
    s = chapter(9, "Downloading and printing",
                "Getting the cards out of the app.")
    s += sub("A whole class")
    s += steps([
        f"Open {b('Studies')} and click the class, then {b('Results')} (or "
        f"{b('Remarks')}).",
        f"Click {b('Report cards')} and choose a term, or {b('Annual report')}.",
        "A PDF opens in a new tab with one page per student. Print it, or save it, from "
        "the browser.",
    ])
    s += sub("One student")
    s += para(f"Use {b('Report card')} on the student's profile. It gives the same card "
              "as the class's PDF, for that student only.")
    s += note("A whole class's cards take a few seconds to prepare. Wait for the PDF "
              "rather than clicking again.")
    s += shot("studies-results", "A class's Results page, where the Report cards menu is",
              max_height=90 * mm)
    return s


def checklist_part():
    s = chapter(10, "Before printing: a checklist",
                "What to check so the cards come out complete.")
    s += steps([
        "Every subject on the level's list is one the class is really taught. Switch off "
        "the others (Part 1).",
        "Every subject has at least one CAT and the exam for the term, and every "
        "student has a mark in every test. The class's marks page shows each subject's "
        "status, and the Results page names any subjects still missing for a student.",
        "The class teacher has typed the remarks, or the school has decided to write "
        "them by hand.",
        "The head teacher's comments, and for the annual card the decisions, are in.",
        "The school's logo and contact details are correct in Settings.",
        "Download the cards and check that none says PROVISIONAL.",
    ])
    s += sec("Common questions")
    s += table(["Question", "Answer"], [
        ["Why is there a dash instead of a figure?",
         "Something it needs is missing: a mark, a test, or (for the annual figures) a "
         "whole term. See Parts 3, 4 and 6."],
        ["Why does a student have no position?",
         "Students are placed only when every subject is complete for them. Enter the "
         "missing marks and download again."],
        ["The position says 2 / 42, but only 40 students are placed.",
         "The second number is everyone who was in the class that term, placed or not."],
        ["We corrected a mark. Do we need to do anything else?",
         "No. Download the cards again; they are worked out from the marks as they are "
         "now."],
        ["We changed a subject's maximum, but the card did not change.",
         "Terms whose sheet was already started keep the maximum they started with "
         "(Part 1)."],
        ["A student moved class mid-term. Which card is right?",
         "Both: each class prints a card with the marks entered in that class (Part 5)."],
    ], widths=[0.4, 0.6])
    return s


def story():
    s = cover()
    s += overview()
    s += subjects_part()
    s += marks_part()
    s += subject_result_part()
    s += term_part()
    s += who_part()
    s += term_vs_annual_part()
    s += words_part()
    s += printed_part()
    s += printing_part()
    s += checklist_part()
    return s


# ---------------------------------------------------------------------------
# TVET edition (--tvet, 2026-12-09)
# ---------------------------------------------------------------------------

def tvet_overview():
    s = [PageBreak(), P("IN SHORT", eyebrow), P("From marks to a printed report", title_style),
         P("A learner's assessment report is not typed. Apart from the comments and the "
           "deliberation, every figure on it is worked out by the app from the marks "
           "trainers enter, at the moment the report is downloaded.", lead)]
    s += steps([
        f"{b('Modules.')} Each RTQF level has its modules: complementary, general and "
        "specific, each with a weight of its credits times 10.",
        f"{b('Assessments and marks.')} For each level, module and term, trainers add "
        "formative, integrated and comprehensive assessments (integrated for specific "
        "modules only) and enter every learner's marks.",
        f"{b('The term.')} The app works out each module's term mark, the term's total "
        "and percentage over the modules assessed, and the position in the level. Where "
        "the school uses Discipline, it adds behaviour.",
        f"{b('The year.')} Each module's annual average, its percentage against the "
        "pass line, any re-assessment, and the decision: Competent (C) or Not Yet "
        "Competent (NYC).",
        f"{b('Words.')} The trainer's comments each term, the School Manager's comment, "
        "and at the end of the year RTB's deliberation.",
        f"{b('Printing.')} Anyone who can open Studies downloads the reports, a page per "
        "learner, for a term or for the whole year.",
    ])
    s += sec("Three things worth knowing first")
    s += bullets([
        "<b>Nothing on a report is stored.</b> It is worked out again on every download, "
        "from the same marks the Results page uses, so the two always agree. If a mark "
        "is wrong, correct it and download again.",
        "<b>N/A, a blank and a dash are different.</b> N/A appears under Integrated "
        "Assessment for complementary and general modules, which never take one. A blank "
        "means an assessment, or the whole module, was not given that term. A dash (—) "
        "means a figure is not available yet because a mark is missing. None of them is "
        "ever a zero.",
        "<b>A report with marks still missing says so.</b> It is marked "
        "<b>PROVISIONAL: some marks are not entered yet.</b> at the bottom.",
    ])
    s += sec("Who does what")
    s += table(["Task", "Who"], [
        ["Add trades and modules, set the pass lines", "School administrators and the DOS"],
        ["Add assessments, enter marks and re-assessments",
         "School administrators and the DOS, for every module; a trainer, for the "
         "modules they teach in that level"],
        ["The trainer's comments (the level teacher's remark in the app)",
         "The level's own level teacher, the head teacher, the DOS and school "
         "administrators"],
        ["The School Manager's comment (the head teacher's comment in the app) and the "
         "deliberation", "The head teacher, the DOS and school administrators"],
        ["See marks and results, and download reports", "Everyone who can open Studies"],
    ], widths=[0.42, 0.58])
    return s


def tvet_modules_part():
    s = chapter(1, "Modules and their weights",
                "What a level is assessed in, and how much each module counts.")
    s += para(
        f"Each RTQF level (Level 3, 4 and 5) has its modules on the {b('Studies')} page. "
        "A module is <b>Complementary</b>, <b>General</b> or <b>Specific</b>, and either "
        "belongs to one trade or is shared by every trade at its level.",
        "A module's <b>weight</b> is its credits times 10: a module of 10 credits is "
        "marked out of 100, one of 3 credits out of 30. The weight is what the module "
        "counts for in the totals.")
    s += sec("Which modules appear on a level's reports")
    s += bullets([
        "The modules of the level's trade at its RTQF level, and those every trade "
        "shares, that are <b>switched on</b>.",
        "A module switched off only appears in a term in which it was already assessed "
        "in that level.",
        "A level with no trade takes only the modules every trade shares.",
    ])
    s += note("Unlike a General Education class, a module with no assessment in a term "
              "does not hold anyone back: it is blank for that term and is left out of "
              "the term's total. A module counts in a term once its sheet has an "
              "assessment.", label="Good to know")
    s += sec("Changing a module's credits")
    s += para("When a term's first assessment is added to a module for a level, the app "
              "keeps a copy of its weight for that level and term. Changing the credits "
              "later affects only terms not yet started, so marked terms do not shift.")
    return s


def tvet_marks_part():
    s = chapter(2, "Assessments and marks",
                "How a trainer records a term's work in a module.")
    s += para("Each level has a mark sheet for every module in every term. On it, the "
              "trainer adds RTB's three kinds of assessment, as many of each as are "
              "given:")
    s += table(["Kind", "On the report", "Each term the module is assessed"], [
        ["Formative assessment", "F", "At least one is needed"],
        ["Integrated assessment", "I", "Specific modules only, and optional (blank when "
         "none is given). Complementary and general modules never take one: N/A"],
        ["Comprehensive assessment", "C", "At least one is needed"],
    ], widths=[0.25, 0.2, 0.55])
    s += bullets([
        "Each assessment can be out of any number the trainer chooses: a formative out "
        "of 20, a comprehensive out of 100.",
        "Marks are whole numbers, from 0 up to the assessment's maximum.",
        "A blank box means \"not entered yet\". It is not the same as 0.",
    ])
    return s


def tvet_module_result_part():
    s = chapter(3, "A module's term mark",
                "How a module's assessments become one mark out of its weight.")
    s += sec("The calculation")
    s += [P("Each kind's part = (its marks added up ÷ its maximums added up) × the "
            "module's weight", formula),
          P("<b>Term mark = the average of the parts of the kinds given</b>, rounded to "
            "a whole number (a half rounds up)", formula),
          Spacer(1, 8)]
    s += worked([
        "Backend Development, weight 100. Formative 1: 15 out of 20. Formative 2: 24 out "
        "of 30. Comprehensive: 71 out of 100. No integrated assessment this term.",
        "Formative: (15 + 24) ÷ (20 + 30) = 0.78; 0.78 × 100 = <b>78</b>",
        "Comprehensive: 71 ÷ 100 = 0.71; 0.71 × 100 = <b>71</b>",
        "Integrated: none given (blank on the report), so the mark is the average of "
        "two parts",
        "Term mark: (78 + 71) ÷ 2 = 74.5, rounded = <b>75 out of 100</b>",
    ], label="Example 1")
    s += worked([
        "Database Design, a specific module, weight 30. Formative: 8 out of 10. "
        "Integrated: 14 out of 20. "
        "Comprehensive: 31 out of 50.",
        "Formative: 0.80 × 30 = <b>24</b>. Integrated: 0.70 × 30 = <b>21</b>. "
        "Comprehensive: 0.62 × 30 = <b>18.6</b>",
        "Term mark: (24 + 21 + 18.6) ÷ 3 = 21.2, rounded = <b>21 out of 30</b>",
    ], label="Example 2")
    s += sec("Points to note")
    s += bullets([
        "<b>Assessments of one kind are added up together</b>, not averaged one by one, "
        "so one out of 40 counts four times as much as one out of 10.",
        "<b>Each kind counts the same</b> in the term mark, whatever the number of "
        "assessments of that kind.",
        "The parts are printed to one decimal place; the term mark is a whole number.",
        "<b>A term mark appears only when it is complete</b>: every assessment on the "
        "sheet is marked for that learner, and the sheet has at least one formative and "
        "one comprehensive. Until then the report shows the parts available and a dash.",
    ])
    return s


def tvet_term_part():
    s = chapter(4, "The term: total, percentage, position and behaviour",
                "How a learner's modules add up to a term.")
    s += sec("Term total and percentage")
    s += [P("Term total = the term marks of the modules assessed that term, added up", formula),
          P("Out of = those modules' weights added up (the total of the weights assessed)",
            formula),
          P("<b>Percentage = term total ÷ out of × 100</b>, to two decimal places", formula),
          Spacer(1, 8)]
    s += worked([
        "Backend Development 75 / 100, Workplace English 21 / 30, Applied Mathematics "
        "40 / 60. Industrial Attachment was not assessed this term: blank.",
        "Term total: 75 + 21 + 40 = <b>136</b>, out of 100 + 30 + 60 = <b>190</b>",
        "Percentage: 136 ÷ 190 × 100 = <b>71.58%</b>",
    ])
    s += para("Modules not assessed that term are left out of both figures. The total "
              "and percentage appear only when every module assessed that term has a "
              "term mark for the learner.")
    s += sec("Position in the level")
    s += para("Learners are placed by their term percentage, highest first. Learners with "
              "the same percentage share a position, and the next is skipped (1, 2, 2, "
              "4). A learner without a complete term is not placed. The position is "
              "printed with the number of learners in the level that term, for example "
              "<b>2 / 31</b>.")
    s += sec("Behaviour")
    s += para(f"When the school uses Discipline, the report has a {b('Behaviour (out of 40)')} "
              "row: the learner's discipline score for each term, as Discipline shows it. "
              "The annual report's figure is the average of the terms' scores. Behaviour "
              "is reported beside the marks; it is not part of the total.")
    return s


def tvet_year_part():
    s = chapter(5, "The year",
                "How the terms add up to each module's annual average and the year's "
                "result.")
    s += sec("A module's annual average")
    s += para("As RTB's report works it out: each kind's average over the terms it was "
              "given, then the average of those, rounded to a whole number. Only terms "
              "with a complete term mark count.")
    s += worked([
        "Backend Development, weight 100. Formative: 78, 82 and 70 in Terms 1 to 3. "
        "Integrated: 80, given in Term 2 only. Comprehensive: 71, 60 and 65.",
        "Formative average: (78 + 82 + 70) ÷ 3 = 76.67",
        "Integrated average: 80 ÷ 1 = 80",
        "Comprehensive average: (71 + 60 + 65) ÷ 3 = 65.33",
        "Annual average: (76.67 + 80 + 65.33) ÷ 3 = <b>74 out of 100</b>, so <b>74%</b>",
    ])
    s += sec("The year's total, percentage and position")
    s += table(["On the annual report", "How it is worked out"], [
        ["A module's annual %", "Its annual average ÷ its weight × 100, printed to "
         "one decimal (for example 69.5%)"],
        ["Total of the weights assessed", "The weights of every module assessed in any "
         "term of the year, added up"],
        ["The year's total", "The modules' annual averages, added up"],
        ["Percentage", "The year's total ÷ the weights assessed × 100, to two decimals"],
        ["Position", "By the year's percentage, ties shared, among everyone who was in "
         "the level in any term of the year"],
        ["Modules not yet competent", "How many modules are NYC (Part 6)"],
    ], widths=[0.34, 0.66])
    s += note("A module still missing a term's mark for a learner gives an average "
              "\"so far\", and the learner's year has no total, percentage or position "
              "until the mark is in.")
    return s


def tvet_competence_part():
    s = chapter(6, "Pass lines, re-assessment and competence",
                "How each module's decision, C or NYC, is reached.")
    s += para(f"The {b('Pass lines')} on the Studies page hold the percentage each kind "
              "of module must reach. RTB's are the default; a school may change them for "
              "the current academic year. A new year starts from the last year's, and an "
              "earlier year's never change.")
    s += table(["Kind of module", "RTB's pass line"], [
        ["Complementary", "50%"], ["General", "50%"], ["Specific", "70%"],
    ], widths=[0.5, 0.5])
    s += steps([
        "A module whose annual % reaches its pass line is <b>C</b> (Competent).",
        f"Below the line, a {b('Re-assessment %')} may be entered on the module's page "
        f"by whoever may mark it. It is counted instead of the annual %: reaching the "
        f"line makes the module C.",
        "Below the line with no re-assessment, or a re-assessment below the line, the "
        "module is <b>NYC</b> (Not Yet Competent).",
    ])
    s += table(["Module", "Annual %", "Line", "Re-assessment", "Decision"], [
        ["Backend Development (specific)", "74%", "70%", "—", "C"],
        ["Workplace English (complementary)", "43%", "50%", "55%", "C"],
        ["Applied Mathematics (general)", "41%", "50%", "—", "NYC"],
    ], widths=[0.36, 0.15, 0.12, 0.2, 0.17])
    s += note("The annual % is printed to one decimal, so a learner just under the line "
              "does not look as if they reached it: 139 out of 200 is 69.5%, NYC under a "
              "70% line, where a whole number would have shown 70. The decision always "
              "uses the exact figure.")
    return s


def tvet_who_part():
    s = chapter(7, "Who gets a report",
                "Which learners a level's reports are printed for.")
    s += para("A term's reports go to every learner who was in the level <b>during that "
              "term</b>: enrolled before the term ended, and not moved out before it "
              "began, in alphabetical order. A learner who moved level mid-term gets a "
              "report in each, with the marks each gave them. A learner expelled from "
              "the level gets none for the term of the expulsion or later; a learner "
              "deleted from the school gets none at all.")
    return s


def tvet_words_part():
    s = chapter(8, "Comments and the deliberation",
                "The words on the report, typed in the app or written by hand.")
    s += para(f"Open a level's {b('Results')} page, then {b('Remarks')}. Choose a term or "
              f"{b('Annual')}, type, and click {b('Save')}. At a TVET school the app "
              "calls the head teacher the <b>School Manager</b>, as the report does; the "
              "trainer's comment keeps the app's name.")
    s += table(["On the report", "In the app", "When"], [
        ["Trainer's comments", "Level teacher's remark", "Each term"],
        ["School Manager", "School Manager's comment", "Each term, and for the year"],
        ["Deliberation", "Decision", "The year (annual report)"],
    ], widths=[0.3, 0.38, 0.32])
    s += para(f"The year's last term prints as the annual report, so its report carries "
              f"the School Manager's comment written under {b('Annual')}. A note on that "
              f"term's Remarks page says so: a School Manager's comment typed for that "
              f"term is kept but not printed. The trainer's comments for it print as "
              f"usual.")
    s += para("The deliberation is one of RTB's five:")
    s += bullets([
        "Promoted at first sitting", "Re-assessment required", "Advised to repeat",
        "Dismissed", "Promoted after re-assessment",
    ])
    s += para("Under each learner's decision, the Remarks page says how many modules they "
              "are not yet competent in. If <b>Promoted at first sitting</b> or "
              "<b>Promoted after re-assessment</b> is chosen for a learner with modules "
              "still NYC, a warning appears in amber. It does not stop the save.")
    s += para("Each comment is at most 160 characters. A trainer's comment or a "
              "deliberation left blank prints as an empty space to write in by hand. "
              "When no term on the report has a trainer's comment, the row for them is "
              "left off.")
    s += sec("The School Manager's comment from the results")
    s += para("A School Manager's comment left blank is not printed empty: the report "
              "prints one chosen from the learner's results.")
    s += table(["Results", "Comment printed"], [
        ["Any module Not Yet Competent", "“Needs to improve in N module(s).”"],
        ["Every module Competent, 80% or above", "“Excellent performance. Keep it up.”"],
        ["Every module Competent, 70% to below 80%", "“Very good work.”"],
        ["Every module Competent, below 70%", "“Good work. Aim higher.”"],
    ], widths=[0.5, 0.5])
    s += para("The annual report goes by the year's percentage and each module's "
              "decision, re-assessments included (Part 6). A term's report goes by that "
              "term's percentage and each module's decision for the year so far, over "
              "that term and the ones before it: the C or NYC the report prints. With no "
              "percentage yet, nothing is printed.")
    s += worked([
        "Annual report. Every module C except Applied Mathematics (NYC).",
        "One module NYC, so: <b>“Needs to improve in 1 module.”</b>",
        "If Applied Mathematics had passed its re-assessment, every module would be C, "
        "and with a year of 74.5%: <b>“Very good work.”</b>",
    ])
    s += para("The comment is worked out each time the report is downloaded, so it "
              "follows the latest marks; it is never saved. On the Remarks page it shows "
              "in grey in the empty box (<i>Blank: the report prints “…”</i>). Anything "
              "typed there replaces it.")
    return s


def tvet_printed_part():
    s = chapter(9, "What the printed report shows",
                "One portrait page per learner, laid out as RTB schools' reports are.")
    s += table(["Part of the report", "What is on it"], [
        ["Heading", "REPUBLIC OF RWANDA, MINISTRY OF EDUCATION, the school's location, "
         "name and contact details on the left; the school's logo in the middle; the "
         "academic year, level, learner's name and code, and which report, on the right"],
        ["Qualification", "LEARNER'S ASSESSMENT REPORT, then the RTQF level, the "
         "qualification title (for example TVET Certificate IV in Software Development), "
         "the trade and the sector"],
        ["Marks table", "Columns for every term of the year and for the year. A behaviour "
         "row (out of 40). Then the modules grouped as Complementary, General and "
         "Specific, each with its code, title and weight. For each term: Formative "
         "Assessment, Integrated Assessment, Comprehensive Assessment and the Average mark. For the year: the annual "
         "average, annual %, re-assessment and decision (C or NYC)"],
        ["Summary rows", "Total weights of the modules assessed, the totals, Percentage "
         "and Position for each term and the year, and the class trainer's comments for "
         "each term (left off when there are none)"],
        ["Key", "What the weight, N/A, C, NYC and — mean, the pass lines, and how the "
         "annual average is made"],
        ["Foot", "On the annual report, the five deliberations with the chosen one ticked, "
         "and under a School Manager heading the comment (typed, or from the results), "
         "the date in numbers (16/12/2026), room for the signature and stamp, and the "
         "School Manager's name in capitals over the line. On a term's report, the "
         "School Manager's part alone"],
        ["Foot of the page", "PROVISIONAL, when marks are missing; nothing otherwise"],
    ], widths=[0.24, 0.76])
    s += para("A term not yet reached is left blank, and so is a module not taught in a "
              "term. A term's report already fills in the annual columns from the terms "
              "marked so far: after Term 1 they show Term 1's figures, after Term 2 the "
              "average of both. Vertical green lines separate the terms and the year. "
              "The module table prints smaller than the rest of the "
              "report, so that a level with twenty or more modules still fits one page. "
              "The page is A3, the size of the reports RTB schools are used to; to print "
              "on A4, choose \"Fit to page\".")
    return s


def tvet_printing_part():
    s = chapter(10, "Downloading and printing", "Getting the reports out of the app.")
    s += steps([
        f"Open {b('Studies')}, click the level, then {b('Results')} (or {b('Remarks')}).",
        f"Click {b('Report cards')} and choose a term, or {b('Annual report')}.",
        "A PDF opens with one page per learner. Print it, or save it, from the browser.",
    ])
    s += para(f"For one learner, use {b('Report card')} on the learner's profile.")
    s += sec("Before printing: a checklist")
    s += steps([
        "Every module the level is taught this term has its formative and comprehensive "
        "assessments, and every learner a mark in each. The level's marks page shows "
        "each module's status.",
        "For the annual report: re-assessments are entered for the modules below the "
        "pass line, and the deliberations chosen.",
        "The trainer's comments are typed, or the school will write them by hand. A "
        "School Manager's comment left blank is printed from the results (Part 8).",
        "No learner with modules still NYC is marked Promoted by mistake: the Remarks "
        "page warns in amber.",
        "Download the reports and check that none says PROVISIONAL.",
    ])
    s += sec("Common questions")
    s += table(["Question", "Answer"], [
        ["Why is a module blank for a term?",
         "It had no assessment that term, so it does not count in that term (Part 1)."],
        ["Why is Integrated Assessment always N/A for some modules?",
         "Only specific modules take integrated assessment. Complementary and general "
         "modules print N/A there every term, as RTB's reports do (Part 2)."],
        ["Why is there a dash instead of a mark?",
         "A mark is missing, or the sheet has no formative or no comprehensive yet "
         "(Part 3)."],
        ["Why does the year's percentage differ from the average of the terms'?",
         "The year adds up each module's annual average over the weights assessed in "
         "the year; it is not an average of percentages (Part 5)."],
        ["A learner passed the re-assessment. Do we change their mark?",
         "No. Enter the re-assessment on the module's page; the decision becomes C "
         "(Part 6)."],
        ["Nobody typed a School Manager's comment, but the report has one. Why?",
         "A blank comment is printed from the learner's results (Part 8). Type one on "
         "the Remarks page to replace it."],
        ["Whose name is printed under the School Manager's signature?",
         "The staff member whose position is Head Teacher (School Manager), active or "
         "on leave. With none, the line is left blank."],
    ], widths=[0.4, 0.6])
    return s


def tvet_story():
    s = cover()
    s += tvet_overview()
    s += tvet_modules_part()
    s += tvet_marks_part()
    s += tvet_module_result_part()
    s += tvet_term_part()
    s += tvet_year_part()
    s += tvet_competence_part()
    s += tvet_who_part()
    s += tvet_words_part()
    s += tvet_printed_part()
    s += tvet_printing_part()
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
                          bottomMargin=BM, title=f"{APP} - {DOC_TITLE}",
                          author=COMPANY, subject=DOC_TITLE,
                          creator=COMPANY)
    frame = Frame(LM, BM, CW, H - TM - BM, leftPadding=0, rightPadding=0,
                  topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate("cover", frames=[frame]),
                          PageTemplate("main", frames=[frame], onPage=furniture)])
    doc.build(tvet_story() if TVET else story())
    return doc.page


# Built twice: the first pass counts the pages for "Page x of y".
TOTAL[0] = build(OUT)
TOTAL[0] = build(OUT)
print("pages:", TOTAL[0])
