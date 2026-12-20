"""Prime School Hub - User Guide (PDF manual).

Run:  python user-guide.py Prime-School-Hub-User-Guide.pdf
      python user-guide.py --schools-only Prime-School-Hub-User-Guide-Schools.pdf

Needs reportlab, svglib and Pillow, as service-agreement.py does. The logos are
read from public/images.

--schools-only leaves out chapters 9 and 10 (System Monitors), for the copy
handed to schools: they describe Prime Systems Hub's own tools.

Screenshots: every shot("name", ...) below is drawn as a marked box saying
which screen to capture. Save that screen as manual-screenshots/<name>.png
(or .jpg) beside this script and rebuild: the picture replaces the box.

The wording follows the app's own labels, read from the code on 2026-11-05.
When a button or message is renamed in the app, change it here too.
"""
import sys
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate, CondPageBreak, Flowable, Frame, Image, KeepTogether,
    NextPageTemplate, PageBreak, PageTemplate, Paragraph, Spacer, Table, TableStyle,
)
from reportlab.platypus.tableofcontents import TableOfContents
from svglib.svglib import svg2rlg

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
SCHOOLS_ONLY = "--schools-only" in sys.argv
OUT = ARGS[0] if ARGS else "user-guide.pdf"

HERE = Path(__file__).resolve().parent
IMAGES = HERE.parent / "public" / "images"
SHOTS = HERE / "manual-screenshots"
APP = "Prime School Hub"
COMPANY = "Prime Systems Hub"
ADDRESS = "Kigali, Kacyiru"
PHONE = "0784367938"
EDITION = "December 2026"

# Inked for paper, as the Service Agreement and the app's own PDFs are: black
# body text, a dark grey that still prints solid, nothing under 9pt.
NAVY = colors.HexColor("#1F3A5F")
TINT = colors.HexColor("#EEF2F7")
AMBER_TINT = colors.HexColor("#FDF6E3")
AMBER = colors.HexColor("#8A5A00")
INK = colors.HexColor("#000000")
MUTED = colors.HexColor("#374151")
RULE = colors.HexColor("#4B5563")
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
chapter_style = ParagraphStyle("chapter", fontName=SANS_B, fontSize=22, leading=26,
                               textColor=NAVY, spaceAfter=6)
eyebrow = ParagraphStyle("eyebrow", fontName=SANS_B, fontSize=9.5, leading=12,
                         textColor=MUTED, spaceAfter=2)
section_style = ParagraphStyle("section", fontName=SANS_B, fontSize=13, leading=16,
                               textColor=NAVY, spaceBefore=12, spaceAfter=5)
sub_style = ParagraphStyle("sub", fontName=SANS_B, fontSize=10.5, leading=13.5,
                           textColor=INK, spaceBefore=6, spaceAfter=3)
who_style = ParagraphStyle("who", parent=body, fontSize=9.5, leading=12.5,
                           textColor=MUTED, spaceAfter=6)
item = ParagraphStyle("item", parent=body, spaceAfter=3)
cell = ParagraphStyle("cell", fontName=SANS, fontSize=9, leading=12, textColor=INK)
head_cell = ParagraphStyle("headcell", parent=cell, fontName=SANS_B, textColor=colors.white)
caption = ParagraphStyle("caption", fontName=SANS, fontSize=9, leading=11.5,
                         textColor=MUTED, alignment=TA_CENTER)
toc_title = ParagraphStyle("toctitle", parent=chapter_style, spaceAfter=14)


# ---------------------------------------------------------------------------
# Building blocks used by the content below
# ---------------------------------------------------------------------------

class Heading(Paragraph):
    """A paragraph that goes into the contents and the PDF's bookmarks."""

    def __init__(self, text, style, level, key):
        super().__init__(text, style)
        self.toc_level, self.toc_key, self.toc_text = level, key, text


_keys = [0]


def _key():
    _keys[0] += 1
    return f"h{_keys[0]}"


def P(text, style=body):
    return Paragraph(text, style)


def chapter(number, title, intro):
    """A new chapter on a new page."""
    return [PageBreak(),
            P(f"CHAPTER {number}", eyebrow),
            Heading(title, chapter_style, 0, _key()),
            P(intro, lead)]


def part(number, title, intro):
    """A part title page (used for the System Monitor part)."""
    return [PageBreak(), Spacer(1, 50 * mm),
            P(f"PART {number}" if number else APP.upper(), eyebrow),
            Heading(title, ParagraphStyle("part", parent=chapter_style, fontSize=28,
                                          leading=32), 0, _key()),
            Spacer(1, 4),
            P(intro, lead)]


def sec(title):
    return [CondPageBreak(45 * mm), Heading(title, section_style, 1, _key())]


def sub(title):
    return [CondPageBreak(30 * mm), P(title, sub_style)]


def who(text):
    return [P(f"<b>Who can do this:</b> {text}", who_style)]


def para(*texts):
    return [P(t) for t in texts]


def steps(items):
    """Numbered steps, each a line or a (line, [sub-points]) pair."""
    rows = []
    for i, entry in enumerate(items, 1):
        text, extra = (entry if isinstance(entry, tuple) else (entry, []))
        content = [P(text, item)] + [P(f"&bull;&nbsp; {e}", ParagraphStyle(
            "si", parent=item, leftIndent=18, firstLineIndent=-10, fontSize=9.5,
            leading=13)) for e in extra]
        rows.append([P(f"<b>{i}</b>", ParagraphStyle("n", parent=item, textColor=NAVY)),
                     content])
    t = Table(rows, colWidths=[8 * mm, CW - 8 * mm], hAlign="LEFT")
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("LEFTPADDING", (0, 0), (-1, -1), 0),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                           ("TOPPADDING", (0, 0), (-1, -1), 0),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 2)]))
    return [t, Spacer(1, 4)]


def bullets(items):
    out = [P(f"&bull;&nbsp; {t}", ParagraphStyle("b", parent=item, leftIndent=10,
                                                firstLineIndent=-10)) for t in items]
    return out + [Spacer(1, 3)]


def note(text, label="Note", warn=False):
    """A tinted box for something easy to miss."""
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


def table(headers, rows, widths=None):
    data = [[P(h, head_cell) for h in headers]] + \
           [[P(c, cell) for c in r] for r in rows]
    if widths is None:
        widths = [CW / len(headers)] * len(headers)
    else:
        widths = [w * CW for w in widths]
    t = Table(data, colWidths=widths, repeatRows=1, hAlign="LEFT")
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), NAVY),
                           ("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, TINT]),
                           ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
                           ("LEFTPADDING", (0, 0), (-1, -1), 5),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                           ("TOPPADDING", (0, 0), (-1, -1), 4),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]))
    return [t, Spacer(1, 8)]


class ShotBox(Flowable):
    """Where a screenshot goes, until one is saved under its name."""

    def __init__(self, name, what, height=58 * mm):
        super().__init__()
        self.name, self.what, self.h = name, what, height

    def wrap(self, aw, ah):
        self.width, self.height = aw, self.h
        return self.width, self.height

    def draw(self):
        c = self.canv
        c.saveState()
        c.setFillColor(colors.HexColor("#F7F8FA"))
        c.setStrokeColor(LINE)
        c.setLineWidth(0.9)
        c.setDash(4, 3)
        c.roundRect(0, 0, self.width, self.height, 4, stroke=1, fill=1)
        c.setDash()
        c.setFillColor(MUTED)
        c.setFont(SANS_B, 10)
        c.drawCentredString(self.width / 2, self.height / 2 + 4, "SCREENSHOT")
        c.setFont(SANS, 9)
        c.drawCentredString(self.width / 2, self.height / 2 - 10,
                            f"Save as manual-screenshots/{self.name}.png")
        c.restoreState()


def shot(name, what):
    """A screenshot of `what`: the saved picture if there is one, else a box."""
    found = next((SHOTS / f"{name}{ext}" for ext in (".png", ".jpg", ".jpeg")
                  if (SHOTS / f"{name}{ext}").exists()), None)
    if found:
        from PIL import Image as PILImage
        with PILImage.open(found) as im:
            w, h = im.size
        scale = min(CW / w, 110 * mm / h)
        pic = Image(str(found), width=w * scale, height=h * scale)
        framed = Table([[pic]], colWidths=[w * scale])
        framed.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.6, LINE),
                                    ("LEFTPADDING", (0, 0), (-1, -1), 0),
                                    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                                    ("TOPPADDING", (0, 0), (-1, -1), 0),
                                    ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
        visual = framed
    else:
        visual = ShotBox(name, what)
    return [Spacer(1, 4), KeepTogether([visual, Spacer(1, 3), P(what, caption)]),
            Spacer(1, 10)]


def logo(filename, size):
    """An SVG logo trimmed to its artwork and scaled into a `size` square."""
    import re
    import tempfile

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
    """A button, field or menu name, as written on screen."""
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
    edition = "For school administrators and staff" if SCHOOLS_ONLY else \
        "For school administrators, staff and System Monitors"
    return [
        marks,
        Spacer(1, 62 * mm),
        P(APP.upper(), ParagraphStyle("ce", parent=eyebrow, fontSize=12, leading=15)),
        P("User Guide", ParagraphStyle("ct", parent=chapter_style, fontSize=40,
                                       leading=46, spaceAfter=10)),
        P("How the app works, task by task.", ParagraphStyle(
            "cs", parent=lead, fontSize=14, leading=19)),
        Spacer(1, 6),
        P(edition, lead),
        Spacer(1, 70 * mm),
        P(f"<b>{COMPANY}</b>&nbsp;&nbsp;·&nbsp;&nbsp;{ADDRESS}&nbsp;&nbsp;·&nbsp;&nbsp;"
          f"Tel {PHONE}", ParagraphStyle("cf", parent=body, textColor=MUTED)),
        P(f"Edition: {EDITION}", ParagraphStyle("cf2", parent=body, textColor=MUTED)),
        NextPageTemplate("main"),
    ]


def contents():
    toc = TableOfContents()
    toc.levelStyles = [
        ParagraphStyle("t0", fontName=SANS_B, fontSize=10.5, leading=14, textColor=NAVY,
                       spaceBefore=7, leftIndent=0, firstLineIndent=0),
        ParagraphStyle("t1", fontName=SANS, fontSize=9.5, leading=12.5, textColor=INK,
                       leftIndent=12, firstLineIndent=0),
    ]
    toc.dotsMinLevel = 0
    return [PageBreak(), P("Contents", toc_title), toc]


def getting_started():
    s = chapter(1, "Getting started",
                f"{APP} keeps a school's students, classes, staff, discipline, "
                f"permissions, marks and report cards, and its SMS to parents, in one "
                f"place. It works in any web browser, on a computer, tablet or phone. "
                f"This chapter explains how to sign in and find your way around.")

    s += sec("Who can do what")
    s += para("What you see depends on your role. Each section of this guide starts by "
              "saying who can do the task it describes.")
    s += table(["Role", "What it is for"], [
        ["School Administrator", "Runs the school in the app: adds staff and gives them "
                                 "logins, edits student details, manages violations and "
                                 "the current term, sends messages to parents and manages "
                                 "the SMS wallet."],
        ["Staff", "Day-to-day work: registers students, creates classes and places students "
                  "in them, records violations, grants permissions, enters marks for the "
                  "subjects they teach, and sees their own staff profile."],
        ["System Monitor", f"Staff of {COMPANY}, who run the system: they create schools, "
                           f"approve SMS, and can enter every school."],
    ], widths=[0.25, 0.75])
    s += para("Some staff positions give a Staff login more:")
    s += bullets([
        "<b>Head Teacher</b> (called <b>School Manager</b> at a TVET school): sees every "
        "staff member's profile, records their attendance and leave, calls parents from "
        "the app, and writes the head teacher's comments and end-of-year decisions on "
        "report cards.",
        "<b>DOS</b> (Director of Studies): manages each level's subjects, enters marks for "
        "every subject, writes the head teacher's comments and decisions on report "
        "cards, and sets the bell schedule and every class's timetable.",
        "<b>Teachers</b>: enter marks for the subjects they teach. A class teacher writes "
        "the class teacher's remarks on their class's report cards.",
    ])
    s += note("If you open a page or a record you are not allowed to see, the app says "
              "it was not found.")

    s += sec("Signing in for the first time")
    s += para("When a login is made for you, you receive an <b>account link</b>: by "
              "email if you gave an email address, otherwise by SMS, or from the person "
              "who made your login. The link lets you choose your password.")
    s += steps([
        "Open the link. It works once, and for 72 hours (the page says until when).",
        (f"If you have no email on your account, fill in {b('Username or email')}: what "
         f"you will sign in with.",
         ["A username is 3 to 30 letters, numbers, dots or underscores, such as "
          "jean.mugisha.",
          f"If your account has an email, it is shown under {b('You will sign in with')} "
          f"and you only choose a password."]),
        f"Type a {b('New password')} (at least 8 characters) and type it again under "
        f"{b('Repeat new password')}.",
        f"Click {b('Set password')}, then {b('Sign in')}.",
    ])
    s += note("If the page says <i>“This link can no longer be used”</i>, the link was "
              "already used, replaced by a newer one, or more than 72 hours old. Ask "
              "whoever gave it to you for a new one.")
    s += shot("set-password", "Choosing a password from an account link")

    s += sec("Signing in")
    s += steps([
        f"Open the app's address in your browser.",
        f"Enter your {b('Username or email')} and {b('Password')}.",
        f"Click {b('Sign in')}.",
    ])
    s += bullets([
        "Once you have chosen a username, sign in with the username, not your email.",
        "If the details are wrong the app says <i>“Those credentials were not "
        "recognised.”</i>",
        "For safety you are signed out after 8 hours. Sign in again to continue.",
        f"To sign out, open your name at the top right and choose {b('Sign out')} "
        f"(also at the bottom of the menu on the left).",
    ])
    s += shot("login", "The sign-in page")

    s += sec("Forgotten password")
    s += para("Ask your school administrator (or, for an administrator, the System "
              "Monitor) to reset it. You receive a new account link and choose a new "
              "password as when you first signed in. Your old password stops working as "
              "soon as the reset is made.")
    s += para(f"To change a password you know, open the address <b>/change-password</b> "
              f"in the app (for example primeschoolhub.com/change-password), enter your "
              f"{b('Current password')} and the new one twice, and click "
              f"{b('Set new password')}.")

    s += sec("The dashboard")
    s += para("After signing in you arrive at your school's dashboard. It shows the "
              "academic year and current term, and a card for each part of the app with "
              "a key figure, such as the number of students or SMS left. Click a card to "
              "open that part.")
    s += shot("dashboard", "The school dashboard")
    s += bullets([
        "Only the parts you may use are shown. Staff do not see Messaging, and the "
        "System Monitor may switch parts off for a school.",
        f"{b('Download')} on the dashboard gives its figures as PDF or Excel.",
    ])

    s += sec("Finding your way around")
    s += bullets([
        f"<b>The menu on the left</b> lists {b('Dashboard')} and every part of the app. "
        "On a phone or tablet, open it with the menu button at the top left.",
        "<b>The top bar</b> shows the school, the current year and term, "
        f"{b('Support')} (see Getting help) and your name. "
        "Click your name for your account details and Sign out.",
        f"<b>{b('Find a student')}</b> (in the top bar on the dashboard, Students and "
        "Discipline pages): type at least two letters of a name or a student ID and "
        "choose the student. From Discipline it opens their discipline page.",
        f"<b>{b('Download')}</b> buttons on most pages give what you see on screen, with "
        "your search and filters, as a PDF to print or an Excel file.",
    ])

    s += sec("Getting help: Support")
    s += who("Every school administrator and staff member.")
    s += para(f"If you are stuck, write to the System Monitors. {b('Support')} is at the "
              f"top of every page, so you can ask from the page where you are stuck (on a "
              f"phone it is a lifebuoy icon).")
    s += steps([
        f"Click {b('Support')}.",
        "Write what you were trying to do and what happened.",
        ("Add a screenshot if it helps: click the picture button beside the box, or "
         "paste a copied picture into it.",
         ["One message can carry up to 3 images (JPEG, PNG or WebP), with or without "
          "words."]),
        f"Click {b('Send')}. On a computer, Enter also sends; Shift + Enter starts a new "
        f"line.",
    ])
    s += bullets([
        f"The answer comes in the same place. A number on {b('Support')} counts the "
        "replies you have not read. It is updated when you open or change page, and "
        "while the chat is open new replies show within about 30 seconds.",
        "If you have not read a reply after 5 minutes and your account has an email "
        "address, an email tells you there is one.",
        "<b>Seen</b> under your message means a System Monitor has opened it.",
        f"If a message is not sent, it stays in the chat with the reason: click "
        f"{b('Try again')}, or {b('Remove')} to drop it.",
        "Your chat is private: only you and the System Monitors can read it. Your "
        "school's administrators cannot.",
    ])
    s += note("Messages and images disappear 7 days after they are sent, answered or "
              "not. Write down anything you need to keep.")
    s += shot("support-chat", "A Support chat, opened from the Students page")

    s += sec("Dates and times")
    s += para("Type dates as DD/MM/YYYY (the slashes are added for you) or pick them "
              "with the calendar button. All times are Kigali time. The school year runs "
              "from September to August in three terms.")

    s += sec("The school logo")
    s += who("School administrators.")
    s += steps([
        "On the dashboard, click the logo tile (it has a camera badge).",
        f"Choose a PNG, JPEG or WebP image and click {b('Upload logo')}.",
    ])
    s += para("The logo appears across the school's pages and on its printed "
              "documents, such as permission slips and report cards. "
              f"{b('Remove logo')} takes it off.")

    s += sec(f"Invoices from {COMPANY}")
    s += who("School administrators.")
    s += para(f"The invoices {COMPANY} sends the school are listed under "
              f"{b('Invoices')} at the bottom of the {b('Settings')} page (in the menu "
              "on the left). They can be read here, not changed.")
    s += bullets([
        "A line at the top gives what is still to pay, and how much of it is overdue.",
        "Each invoice shows its number, the term it is for, when it was issued and "
        f"when it is due, its total, and whether it is {b('Unpaid')}, {b('Overdue')} "
        f"(past its due date) or {b('Paid')} (with the date).",
        f"{b('PDF')} opens the invoice to print or save. It has the bank details to pay "
        "by; use the invoice number as the payment reference.",
        f"{b('Download PDF')} gives the whole list as one PDF.",
    ])
    s += note(f"An invoice shows as Paid once {COMPANY} has recorded the payment, "
              "which can take a few days after the transfer.")
    return s


def students():
    s = chapter(2, "Students",
                "Students holds the school's classes and every student's record. "
                "Registering a student and placing them in a class are two separate "
                "steps: a student can be registered before they have a class, and moving "
                "between classes keeps their history.")

    s += sec("The Students overview")
    s += para(f"Open {b('Students')}. The overview shows {b('Total Students')}, "
              f"{b('Boys')}, {b('Girls')} and {b('Classes')}, and a card for each class "
              f"of this academic year with how many places are filled (marked "
              f"{b('Full')} when the class is full). Click a class card to open it. "
              f"{b('Students List')} opens every student at the school.")
    s += shot("students-overview", "The Students overview with its class cards")

    s += sec("Creating a class")
    s += who("Every school administrator and staff member.")
    s += steps([
        f"On the Students overview, click {b('Create Class')}.",
        (f"Fill in {b('Class name')} (for example Senior 6 A), {b('Level')}, "
         f"{b('Academic year')} and {b('Capacity')} (the number of places, 40 by default).",
         ["The levels offered depend on the school: Nursery 1–3, Primary 1–6, Senior "
          "1–6, or Level 3–5 for a TVET school.",
          "Two classes in the same year cannot have the same name."]),
        f"Click {b('Create class')}.",
    ])
    s += para(f"To change a class later, open it and click {b('Edit Class')}.")

    s += sec("Registering a student")
    s += who("Every school administrator and staff member.")
    s += steps([
        f"Open {b('Students List')} and click {b('Add Student')}.",
        (f"Fill in the student's details. Only {b('Name')} is required.",
         ["Write the name surname first, for example Mugisha Jean Paul.",
          "The Student ID is given automatically (for example KHA20260001) and never "
          "changes.",
          f"{b('Parent 1 phone')} is the number every SMS to parents goes to. A warning "
          f"appears if it is not a Rwandan mobile, because SMS cannot reach it.",
          "A blank admission date means today."]),
        f"Click {b('Add student')}.",
    ])
    s += para("The new student shows as “Not enrolled” until they are placed in a class.")
    s += shot("students-add", "The Add a student dialog")

    s += sec("Placing a student in a class")
    s += who("Every school administrator and staff member.")
    s += steps([
        f"Open the class and click {b('Enrol Student')}.",
        f"Choose the {b('Student')}. Each choice says which class they are in now, if any.",
        f"Click {b('Enrol student')}.",
    ])
    s += note("Enrolling a student who is in another class moves them: the old class is "
              "ended and kept in their history, not deleted. A class that is full refuses "
              "more students until its capacity is raised.")
    s += sub("Removing a student from a class")
    s += para(f"In the class, click the remove icon on the student's row, then "
              f"{b('Remove from class')}. They stay registered, keep their ID and their "
              f"discipline history, and show as “Not enrolled”.")

    s += sec("The Students List")
    s += bullets([
        f"Search by name or student ID; filter by gender ({b('All genders')}) and status "
        f"({b('All statuses')}: Active, Inactive, Graduated, Transferred). "
        f"{b('Clear')} removes the filters.",
        "Click a column heading to sort by it.",
        "A warning under a name means Parent 1 has no phone number, or one SMS cannot "
        "reach. Correct it so the parent receives texts.",
        "Click a student to open their profile.",
    ])

    s += sec("A student's profile")
    s += para("The profile shows the student's photo, details, class, parents and "
              "address, and their <b>Enrolment history</b>: every class they have been in, "
              "with dates.")
    s += bullets([
        f"{b('Edit details')} (school administrators): change any detail except the "
        "Student ID. The student's own phone and email are added here.",
        "Photo (school administrators): click the photo tile to add or change it.",
        f"{b('Report card')} (school administrators and the DOS): the student's report "
        "card for their current class (see Studies).",
        "Calling Parent 1 (administrators and the head teacher): on a phone, tap the "
        "Parent 1 number (or the phone icon in a list) to call.",
    ])
    s += shot("students-profile", "A student's profile")

    s += sec("Downloading class lists")
    s += para(f"{b('Download')} on the Students List or a class gives the list as a PDF "
              f"(ready to print) or Excel, with the search and filters applied.")

    s += sec("Importing students from Excel")
    s += who(f"System Monitors. Ask {COMPANY} to import a school's students in bulk.")
    s += para("A whole list of students can be imported from an Excel file, either to "
              "register them with no class (from the Students List) or straight into a "
              "class (from the class page). The file is checked first and nothing is "
              "imported until every row is valid.")
    s += table(["Column", "Notes"], [
        ["Name *", "Surname first. The only required column."],
        ["Parent 1, Parent 1 phone", "Optional. A student with no Parent 1 phone is "
                                     "imported with a warning: SMS cannot reach their "
                                     "parent until a number is added."],
        ["Gender, Date of birth, Admission date, Status", "Optional. Dates as DD/MM/YYYY."],
        ["Phone, Email, Parent 2, Parent 2 phone", "Optional."],
        ["District, Sector, Cell, Village", "Optional."],
    ], widths=[0.38, 0.62])
    s += para("At most 1,000 students and 2 MB per file, saved as .xlsx. The template "
              "can be downloaded from the import dialog.")
    return s


def staff():
    s = chapter(3, "Staff",
                "Staff holds everyone who works at the school, whether or not they use "
                "the app: their employment details, the classes and subjects they teach, "
                "their attendance and their leave.")

    s += sec("The staff directory")
    s += para(f"Open {b('Staff')}. At the top: {b('Total Staff')} (current staff only), "
              f"{b('Teaching')}, {b('Non-teaching')} and {b('On Leave')}. The "
              f"directory lists everyone, including staff who have left; search by name, "
              f"staff ID, email or department, and filter by position, contract and "
              f"status.")
    s += para("School administrators and the head teacher can open every profile. "
              "Other staff can open only their own.")
    s += para("Positions: Head Teacher, Deputy Head, DOS, Teacher, Administrator, Bursar, "
              "Librarian, Counsellor, Matron, Patron, Support, Other. The first four "
              "count as teaching. Choosing Other asks for the position's title, such as "
              "Driver or Nurse, which is shown instead of \"Other\".")
    s += shot("staff-directory", "The staff directory")

    s += sec("Adding a staff member")
    s += who("School administrators.")
    s += steps([
        f"Click {b('Add Staff')}.",
        (f"Fill in {b('Gender')}, {b('Name')}, {b('Position')}, {b('Employment')} and "
         f"{b('Hire date')} (required), and any optional details.",
         ["The staff ID is given automatically."]),
        (f"To let them use the app, tick {b('Give them a login')}.",
         ["They need an email, or a phone that is a Rwandan mobile.",
          "The login starts as Staff. It can be made a School Administrator afterwards "
          "with Change role."]),
        f"Click {b('Add staff member')}.",
    ])
    s += para("When a login was made, the dialog shows their <b>account link</b> and how "
              "it was sent: emailed, or texted (paid from the school's SMS wallet). Use "
              f"{b('Copy')} to pass it on yourself as well. They open it to choose their "
              "password (see Getting started). The link expires after 72 hours.")
    s += shot("staff-add", "The Add a staff member dialog")

    s += sec("A staff member's profile")
    s += para(f"The profile shows {b('Employment')}, {b('Personal & contact')} and "
              f"{b('System access')} (whether they have a login, and their role here), "
              f"then their posts, attendance and leave.")
    s += sub("Editing a staff member's details")
    s += who("School administrators.")
    s += steps([
        f"On the profile, click {b('Edit details')}.",
        (f"Change any of the details, and the {b('Status')}: Active, On leave, "
         f"Suspended, Resigned or Retired.",
         ["The staff ID cannot be changed.",
          f"Resigned or Retired asks for the {b('End date')}, the day they left."]),
        (f"Read the notes under the form, then click {b('Save changes')}.",
         ["They say what saving will do beyond the details, before anything is done."]),
    ])
    s += para("What a change does:")
    s += bullets([
        "<b>Their login</b> takes the new name, email and phone. If they sign in with "
        "their email, they sign in with the new one from then on. A login also used at "
        "another school, or by an administrator, is left as it is; only the staff "
        "record changes.",
        "<b>Resigned or Retired</b> ends their teaching posts and takes them off their "
        "lessons on this year's timetable, which stay with no teacher. Their login can "
        "no longer open the school, and an unused account link stops working.",
        "<b>Suspended</b> stops their login opening the school. Their posts and lessons "
        "stay.",
        "<b>Back to Active or On leave</b> lets their login open the school again. Posts "
        "that were ended are not brought back.",
        "<b>A non-teaching position</b> (from Teacher, DOS, Head Teacher or Deputy "
        "Head) ends their teaching posts and takes them off their lessons, as leaving "
        "does.",
    ])
    s += note("You cannot suspend yourself or mark yourself as having left, and a school "
              "must always keep at least one active administrator.")
    s += sub("Changing a login's role")
    s += who("School administrators, for someone else's login.")
    s += steps([
        f"On the profile, click {b('Change role')}.",
        f"Choose {b('Staff')} or {b('School Administrator')} and click {b('Save role')}.",
    ])
    s += note("A school must always keep at least one active administrator.")
    s += sub("Resetting a password")
    s += who("School administrators, for a Staff login used only at this school.")
    s += para(f"Click {b('Reset password')} and confirm. Their old password stops working "
              f"at once, and a new account link is issued and sent to them.")
    s += sub("Making someone a Studies manager")
    s += who("School administrators.")
    s += para(f"A Studies manager can do everything the DOS does in Studies and Timetable: "
              f"add and edit subjects, enter and change marks in every subject, write "
              f"remarks and decisions, print report cards and download every Studies "
              f"report, and edit the timetables. The DOS has this already, by their "
              f"position.")
    s += steps([
        f"On the profile, in the {b('Studies')} box, click {b('Make Studies manager')}.",
        "Read what it gives and confirm.",
    ])
    s += para(f"{b('Stop managing Studies')} takes it back. The box shows who last changed "
              f"it and when. It counts only while the staff member is active or on leave, "
              f"and only once they have a login.")
    s += sub("Making someone a Discipline manager")
    s += who("School administrators.")
    s += para(f"A Discipline manager can do everything a school administrator does in "
              f"Discipline: manage the violations list, set the red line, manage and take "
              f"decisions (expelling a student included), record a violation for a whole "
              f"class, edit and delete anyone's records, and see and change the text to "
              f"the parent before it goes. Changing the current term stays with school "
              f"administrators. A Matron or Patron manages the violations list by their "
              f"position, but not the rest unless made a Discipline manager.")
    s += steps([
        f"On the profile, in the {b('Discipline')} box, click {b('Make Discipline manager')}.",
        "Read what it gives and confirm.",
    ])
    s += para(f"{b('Stop managing Discipline')} takes it back. The box shows who last "
              f"changed it and when. It counts only while the staff member is active or "
              f"on leave, and only once they have a login.")

    s += sec("Teaching posts")
    s += who("School administrators.")
    s += steps([
        f"On the profile, click {b('Assign')}.",
        (f"Choose the {b('Role')}: Class teacher, Subject teacher or Assistant.",
         ["A class has one class teacher per year.",
          "A subject teacher needs a subject."]),
        f"Choose the {b('Class')} (and {b('Subject')}) and click {b('Add assignment')}.",
    ])
    s += para(f"{b('End')} closes a post; it stays in the history. Posts matter in "
              f"Studies: a subject teacher enters marks for that subject in that class, "
              f"and the class teacher writes the class's report card remarks.")

    s += sec("Staff attendance")
    s += who("School administrators and the head teacher for anyone; a staff member "
             "for themselves.")
    s += steps([
        f"On the profile, under {b('Attendance')}, click {b('Record day')}.",
        (f"Choose the {b('Date')} and {b('Status')}: Present, Late, Absent, Excused or "
         f"On leave.",
         ["For Late, enter the minutes late."]),
        f"Click {b('Record')}.",
    ])
    s += para("Recording a day again replaces that day's entry. The panel sums up the "
              "term: days recorded, present, late, absent, excused and the attendance "
              "rate.")

    s += sec("Leave")
    s += steps([
        (f"On the profile, under {b('Leave')}, click {b('Log request')}.",
         ["Staff log their own; administrators and the head teacher can log anyone's."]),
        f"Choose the {b('Type')}, the {b('From')} and {b('To')} dates, and a reason if "
        f"useful, then click {b('Log request')}.",
        (f"A school administrator then clicks {b('Approve')} or {b('Reject')}.",
         ["The request stays Pending until then."]),
    ])
    s += para("Each request shows its working days (weekends excluded), who asked and "
              "who decided.")
    return s


def studies():
    s = chapter(4, "Studies",
                "Studies holds what each level is taught, every class's marks, the "
                "results worked out from them, and the report cards printed at the end "
                "of each term and year.")

    s += sec("Who does what in Studies")
    s += table(["Task", "Who"], [
        ["Add and edit subjects", "School administrators and the DOS"],
        ["Add tests and enter marks", "School administrators and the DOS for every subject; "
                                      "a teacher for the subjects they teach in that class"],
        ["Class teacher's remarks", "The class's class teacher, the head teacher, the DOS "
                                    "and school administrators"],
        ["Head teacher's comments and decisions", "The head teacher, the DOS and school "
                                                  "administrators"],
        ["View marks, results and the marksheet", "Everyone"],
        ["Print report cards; download results, the marksheet and a class's marks",
         "School administrators and the DOS"],
        ["Download a subject's mark sheet", "School administrators and the DOS; a teacher "
                                            "for the subjects they teach in that class"],
    ], widths=[0.38, 0.62])
    s += para(f"A {b('Studies manager')}, chosen by a school administrator on the staff "
              f"member's profile, can do everything listed here for the DOS.")

    s += sec("Subjects")
    s += para(f"Open {b('Studies')}. The school's levels are listed by section, each "
              f"with its number of subjects. Click a level to see its subjects. A subject "
              f"belongs to one level: Mathematics in Primary 1 and in Primary 2 are two "
              f"subjects.")
    s += steps([
        f"On a level's page, click {b('Add Subject')}.",
        (f"Fill in {b('Subject')}, {b('Code (optional)')}, {b('Max total marks')} and "
         f"{b('Teacher (optional)')}.",
         ["Max total marks is what the subject is out of in one term, CAT and exam "
          "together, for example 100. It is the subject's weight on the report card.",
          "The teacher chosen teaches the subject to the whole level this year."]),
        f"Click {b('Add subject')}.",
    ])
    s += para("The pencil edits a subject. A subject no longer taught can be switched "
              "off (and back on); subjects are never deleted.")
    s += shot("studies-level", "A level's subjects")

    s += sec("A class's marks")
    s += para("Under Classes on the Studies page, click a class. Choose the term at the "
              "top. Each subject is listed with its teacher, what it is out of, its tests, "
              "how many marks are in and its status: Not started, No CAT yet, No exam "
              "yet, In progress or Complete.")

    s += sec("Entering marks")
    s += para("Click a subject to open its mark sheet. Each term a subject has any "
              "number of <b>CATs</b> and one <b>exam</b>.")
    s += steps([
        (f"Click {b('Add CAT')} or {b('Add exam')}, give it a name if you wish, enter "
         f"what it is {b('Out of')}, and add it.",
         ["Each test can be out of any number, for example a CAT out of 20."]),
        (f"Type each student's mark in the test's column.",
         ["Marks are whole numbers from 0 to the test's maximum. A mark above it turns "
          "red and must be corrected.",
          "Enter moves down the column.",
          "The CAT, exam and total columns are worked out as you type."]),
        f"Click {b('Save marks')} in the bar at the bottom.",
    ])
    s += note("Save before leaving the page: marks typed but not saved are lost. "
              f"{b('Discard')} undoes everything not yet saved.", warn=True)
    s += shot("studies-mark-sheet", "A subject's mark sheet")
    s += sub("How the total is worked out")
    s += para("CATs and the exam count half each. The CATs are added up together, and "
              "each half is scaled to the subject's maximum. For example, for a subject "
              "out of 100 with CATs of 15/20 and 24/30 and an exam of 70/100:")
    s += bullets(["CAT part: 39 of 50, scaled to 50 = <b>39</b>",
                  "Exam part: 70 of 100, scaled to 50 = <b>35</b>",
                  "Total: 39 + 35 = <b>74 / 100</b>"])
    s += para("A student's total appears once every test is marked and the subject has "
              "at least one CAT and the exam. The pencil on a test's column renames it, "
              "changes its maximum or deletes it with its marks.")

    s += sec("Uploading marks from Excel")
    s += para("Instead of typing marks on the page, a subject's teacher, the DOS or an "
              "administrator can fill in an Excel file for the whole class and upload it. "
              "One file is one subject, for one class and one term.")
    s += steps([
        (f"On the subject's mark sheet, click {b('Upload marks')} and choose the "
         f"{b('Assessment')}.",
         ["Choose a test already on the sheet, or a new one (a new CAT or the exam; in "
          f"a TVET school, a new formative, integrated or comprehensive assessment). "
          f"For a new one, type what it is {b('Out of')}.",
          "A new test is added to the sheet only when a file with marks for it is "
          "uploaded."]),
        (f"Click {b('Download template')}.",
         ["The template lists the class's students with their Student ID and has one "
          "column, for the chosen test, already holding the marks given so far."]),
        ("Type the marks into the file and save it.",
         ["Leave the Student IDs as they are: students are found by their ID, not "
          "their name.",
          "Marks are whole numbers from 0 to what the test is out of (the number after "
          "the /).",
          "An empty cell leaves the student's mark as it is."]),
        (f"Back in {b('Upload marks')}, choose the file and click {b('Check file')}.",
         ["Nothing is saved yet. The app says how many marks are new, changed or "
          "unchanged, and which tests the file adds.",
          "Any problem is listed with its row, for example a mark above the maximum "
          "or a Student ID not in the class."]),
        f"When there are no problems, click {b('Save marks')}.",
    ])
    s += note("Nothing is saved while any row has a problem: fix the file and check it "
              "again. To delete a mark, clear it on the mark sheet itself. Save any marks "
              "typed on the page before uploading.")

    s += sec("Results")
    s += para(f"On a class's marks page, click {b('Results')}. Each student's subject "
              f"totals, term total, percentage and position in the class are shown, "
              f"worked out from the marks. Students share a position when tied (1, 2, 2, "
              f"4). A student is placed only once every subject is complete for them; "
              f"the page says which subjects are missing.")
    s += shot("studies-results", "A class's results")

    s += sec("Marksheet")
    s += para(f"On a class's marks page or its Results page, click {b('Marksheet')}. Every "
              f"student is listed with each subject's mark for the term, out of the "
              f"subject's maximum. Then come the term total, the percentage and the "
              f"position in the class, as on the Results page.")
    s += para(f"Click {b('Show CAT and exam')} to split each subject into its parts: the "
              f"{b('CAT')} and {b('Exam')} parts, each out of its share of the subject's "
              f"marks, and the subject's {b('Total')}. {b('Show marks only')} goes back. "
              f"The choice stays as you move between terms.")
    s += para(f"Click {b('The year')} beside the terms for the whole year: each subject's "
              f"{b('Year')} mark (its term totals added up), then the year's total, "
              f"percentage and position. {b('Show each term')} adds each subject's total "
              f"in every term. These are the annual report card's figures, so nobody is "
              f"placed for the year until every term is complete.")
    s += para(f"{b('Download')} gives the marksheet as a PDF to print or as Excel, with the "
              f"same columns as the page: marks only, or every part when they are shown. The PDF "
              f"prints sideways, on A3 paper when the subjects do not fit across A4. When "
              f"even A3 cannot hold them all, the subjects are printed in parts "
              f"(“Part 1 of 2”), each part listing every student.")

    s += sec("Remarks and decisions on report cards")
    s += steps([
        f"On the Results page, click {b('Remarks')}.",
        (f"Choose a term, or {b('Annual')}.",
         ["For a term: the class teacher's remark and the head teacher's comment for "
          "each student.",
          f"For the year: the {b('Decision')} ({b('Promoted')} or {b('Not promoted')}) "
          f"and the head teacher's comment."]),
        "Type the remarks (at most 160 characters each).",
        f"Click {b('Save')}.",
    ])
    s += note("Anything left blank prints as a line to write by hand, so a school can "
              "type some remarks and handwrite others.")
    s += para(f"The year's last term prints as the annual report, so its card carries the "
              f"head teacher's comment written under {b('Annual')}. A note on that term's "
              f"Remarks page says so: a head teacher's comment typed for that term is kept "
              f"but not printed. The class teacher's remarks for it print as usual.")

    s += sec("Printing report cards")
    s += who("School administrators, the DOS and Studies managers.")
    s += steps([
        (f"On a class's Results or Remarks page, open {b('Report cards')} and choose a "
         f"term or {b('Annual report')}.",
         ["One PDF opens with a page for every student, ready to print."]),
        f"For one student, use {b('Report card')} on the student's profile.",
    ])
    s += para("A card shows each subject's CAT, exam and total, the total, percentage, "
              "position in class and conduct (the student's discipline points), then the "
              "remarks, comments and decision. The annual card adds up the three terms.")
    s += note("A card printed before every mark is in says <b>“PROVISIONAL: some marks "
              "are not entered yet.”</b> at the bottom.")
    s += shot("studies-report-card", "A printed report card")
    s += tvet_studies()
    return s


def tvet_studies():
    """Studies in a TVET school (2026-12-09): trades, modules, RTB's list,
    formative / integrated / comprehensive marks, the year, pass lines,
    re-assessment, deliberation and the learner's assessment report. Rules
    as lib/marks.ts works them out."""
    s = sec("Studies in a TVET school")
    s += para("A TVET school's Studies follows RTB's structure, and the app uses its words "
              "everywhere: a class is a <b>level</b> (for example Level 4 SWD A), a subject "
              "is a <b>module</b>, and the school's levels are <b>RTQF levels</b> 3, 4 and "
              "5. Each module is <b>Complementary</b>, <b>General</b> or <b>Specific</b>, "
              "and belongs to one trade or is shared by every trade at its RTQF level. "
              "Everything above holds for a TVET school, except what this section "
              "changes.")
    s += table(["Task", "Who"], [
        ["Trades, modules, adding from RTB's list", "School administrators and the DOS"],
        ["Pass lines", "School administrators and the DOS"],
        ["Assessments, marks and re-assessments", "School administrators and the DOS for "
                                                  "every module; a teacher for the "
                                                  "modules they teach in that level"],
        ["Assessment reports and other downloads", "School administrators and the DOS; a "
                                                   "teacher downloads the modules they teach"],
    ], widths=[0.38, 0.62])

    s += sub("Trades")
    s += steps([
        f"On the Studies page, under {b('Trades')}, click {b('Add Trade')}.",
        (f"Fill in {b('Trade')} (for example Software Development), {b('Sector')} (for "
         f"example ICT and Multimedia) and {b('Code (optional)')}.", []),
        f"Click {b('Add trade')}.",
    ])
    s += para(f"A level is given its trade when it is created: on the Students overview, "
              f"{b('Create level')}, then choose its {b('Trade (optional)')}. A level "
              f"takes the modules its trade has at its RTQF level, plus those shared by "
              f"every trade. A trade no longer taught can be switched off.")

    s += sub("Modules")
    s += steps([
        f"Open an RTQF level from the Studies page and click {b('Add Module')}.",
        (f"Fill in {b('Code (optional)')}, {b('Module title')}, {b('Kind')}, "
         f"{b('Trade')} and {b('Credits')}, and if you wish the periods a week and the "
         f"teacher.",
         [f"Choose {b('Every trade')} for a module every trade at this level shares, "
          f"such as the complementary modules.",
          "A module's <b>weight</b> is its credits times 10: a module of 10 credits is "
          "marked out of 100. The weight is what it counts for in the results."]),
        f"Click {b('Add module')}.",
    ])
    s += para("A level's page lists its modules by kind: complementary, general, then "
              "specific.")

    s += sub("A teacher for each trade")
    s += para("A module shared by every trade can have a different teacher in each "
              "trade, for example English taught by one trainer to Software Development "
              "and by another to the other trades.")
    s += steps([
        f"Add the module, or click {b('Edit')} on it, on its RTQF level's page.",
        (f"Choose its {b('Kind')}, and {b('Every trade')} as its trade (a complementary "
         f"module always is).",
         [f"The teacher field becomes {b('Teacher for every trade')}, and "
          f"{b('A teacher for each trade')} lists the school's trades."]),
        (f"Choose a teacher beside each trade that has its own, and leave the others "
         f"on {b('No teacher of its own')}.",
         [f"{b('Teacher for every trade')} teaches the module in every trade without "
          f"its own teacher, and in levels with no trade."]),
        f"Click {b('Add module')} or {b('Save changes')}.",
    ])
    s += bullets([
        "A trade's own teacher enters the module's marks in that trade's levels; the "
        "teacher for every trade then cannot. A teacher with a teaching post for the "
        "module in a level can still enter its marks there.",
        "The level's page shows each trade's teacher, for example \"Software "
        "Development: Ben Mugisha\", then \"Every other trade: Ana Uwase\". A level's "
        "marks page shows the one teacher for its trade.",
        f"To take a trade's own teacher off, set it back to {b('No teacher of its own')}.",
        "A module that belongs to one trade has just one teacher. For two levels of "
        "the same trade with different teachers, give each one a teaching post on the "
        "staff member's profile.",
    ])

    s += sub("Adding modules from RTB's list")
    s += para("Rather than typing every module, a school can start from RTB's own "
              "curricula: 56 trades with their modules, codes and credits at RTQF "
              "levels 3 to 5.")
    s += steps([
        f"On the Studies page, click {b('Add from the RTB list')}.",
        f"Choose the {b('Trade')} and the {b('RTQF level')}.",
        (f"Untick any module the school does not teach.",
         ["Every module the school does not have yet starts ticked. Those it has are "
          "shown as <b>Already added</b>.",
          "Complementary modules are shared by every trade at the level, so they are "
          "added once."]),
        f"Click {b('Add … modules')}.",
    ])
    s += para("The trade is added too if the school does not have it. The list is only a "
              "starting point: modules added from it can be edited, switched off, or "
              "joined by others, as any module can.")
    s += note("A trade the school has switched off cannot take modules from the list "
              "until it is switched back on.")

    s += sub("Marks: formative, integrated and comprehensive")
    s += para(f"A TVET module's mark sheet takes RTB's three kinds of assessment: "
              f"{b('Add formative assessment')}, {b('Add integrated assessment')} and "
              f"{b('Add comprehensive assessment')}. Add as many of each as you give, each "
              f"out of any number. Integrated assessment is for specific modules only, and "
              f"optional: complementary and general modules have no Add integrated "
              f"assessment button, and their reports print N/A there. Marks are entered "
              f"and saved as described above, or uploaded from Excel with columns such "
              f"as <b>Formative assessment 2 /30</b>.")
    s += para("Each kind's tests are added up and scaled to the module's weight. The "
              "term's mark is the average of the kinds given, rounded to a whole number. "
              "For a module of weight 100 with formatives of 15/20 and 24/30 and a "
              "comprehensive of 71/100:")
    s += bullets(["Formative: 39 of 50, scaled to 100 = <b>78</b>",
                  "Comprehensive: 71 of 100, scaled to 100 = <b>71</b>",
                  "Mark: the average of 78 and 71 = 74.5, rounded = <b>75 / 100</b>"])
    s += para("A learner's mark appears once every test is marked and the module has at "
              "least one formative and one comprehensive.")

    s += sub("Results and the year")
    s += para("A term's results count only the modules with a test that term. The others "
              "are listed under the table as not counted. The term's percentage is the "
              "marks added up over the weights of the modules counted, to two decimals.")
    s += para(f"Click {b('The year')} beside the terms for the whole year: each module's "
              f"annual average (each kind's average over the terms it was given, then "
              f"their average), the year's total and percentage, the position in the "
              f"level, and how many modules each learner is not yet competent in.")
    s += para(f"The {b('Marksheet')} shows each module's {b('Mark')} for a term, out of its "
              f"weight. {b('Show FA, IA and CA')} adds its parts: {b('FA')} (formative), "
              f"{b('IA')} (integrated) and {b('CA')} (comprehensive), each scaled to the "
              f"module's weight. Under {b('The year')} it shows each module's "
              f"{b('Annual')} average and {b('C/NYC')}; {b('Show each term')} adds its mark "
              f"in every term. It downloads as a PDF or Excel, as for any class.")

    s += sub("Pass lines, re-assessment and competence")
    s += para(f"The {b('Pass lines')} panel on the Studies page holds the line each kind of "
              f"module must reach: RTB's 50% for complementary and general modules and "
              f"70% for specific ones, unless the school changes them. They are set for "
              f"the current academic year with {b('Save pass lines')}. A new year starts "
              f"from the last year's, and an earlier year's never change.")
    s += para(f"Under {b('The year')} on a module's page, each learner's annual average and "
              f"{b('Annual %')} are shown. Below the pass line, a {b('Re-assessment %')} "
              f"can be entered by whoever may mark the module. The {b('Decision')} is "
              f"<b>C</b> (Competent) when the annual mark, or the re-assessment, reaches "
              f"the line, and <b>NYC</b> (Not Yet Competent) otherwise.")

    s += sub("Deliberation and the learner's assessment report")
    s += para(f"On the Remarks page, under {b('Annual')}, a TVET level's decision is one of "
              f"RTB's five deliberations: {b('Promoted at first sitting')}, "
              f"{b('Re-assessment required')}, {b('Advised to repeat')}, "
              f"{b('Dismissed')} or {b('Promoted after re-assessment')}.")
    s += para(f"Under each learner's decision, the page says how many modules they are "
              f"not yet competent in. If {b('Promoted at first sitting')} or "
              f"{b('Promoted after re-assessment')} is chosen for a learner with modules "
              f"still NYC, a warning appears in amber. It does not stop the save.")
    s += para(f"At a TVET school the head teacher is called the <b>School Manager</b>, on "
              f"the Staff pages, the Remarks page and the report. The School Manager's "
              f"comment works like the head teacher's.")
    s += sub("The School Manager's comment from the results")
    s += para("When no School Manager's comment is typed for a learner, the report prints "
              "one chosen from their results:")
    s += table(["Results", "Comment printed"], [
        ["Any module Not Yet Competent", "“Needs to improve in N module(s).”"],
        ["Every module Competent, 80% or above", "“Excellent performance. Keep it up.”"],
        ["Every module Competent, 70% to below 80%", "“Very good work.”"],
        ["Every module Competent, below 70%", "“Good work. Aim higher.”"],
    ], widths=[0.5, 0.5])
    s += para(f"The {b('Annual report')} goes by the year's percentage and each module's "
              f"decision, re-assessments included. A term's report goes by that term's "
              f"percentage and each module's decision for the year so far, over that "
              f"term and the ones before it. The comment is worked out each time the "
              f"report is printed, so it follows the latest marks. On the Remarks page it "
              f"shows in grey in the empty comment box (<i>Blank: the report prints "
              f"“…”</i>). Anything typed there replaces it.")
    s += para(f"For a TVET level, {b('Report cards')} prints each learner's assessment "
              f"report on one A3 page, laid out as RTB schools' reports are (on A4, "
              f"print with \"fit to page\"): the "
              f"qualification, trade, sector and RTQF level, then each module by kind with "
              f"its formative, integrated and comprehensive marks and its average for every "
              f"term of the year, the annual columns, the totals, percentage, position and "
              f"behaviour. A term not yet reached is left blank. A term's report already "
              f"fills in the annual columns from the terms marked so far, so after Term 1 "
              f"they show Term 1's figures. The {b('Annual report')} adds the "
              f"re-assessment, the decision and the ticked deliberation. The annual "
              f"percentage of each module is shown to one decimal, for example 69.5.")
    s += para("The report is signed by the class trainer and the School Manager. The "
              "School Manager's name is printed in capitals over the signature line, "
              "taken from the staff member whose position is Head Teacher, with room "
              "below the comment for the signature and the school's stamp. Dates are "
              "written in numbers, day/month/year (16/12/2026). When no term on the "
              "report has a class trainer's comment, the row for those comments is left "
              "off.")
    s += para("The downloads on these pages carry the same: each module's kind, trade, "
              "credits and weight; each kind's part on a mark sheet; and the year's "
              "results with the modules each learner is not yet competent in.")
    return s


def timetable():
    s = chapter(5, "Timetable",
                "The Timetable holds when each section's periods and breaks fall (the "
                "bell schedule), every class's week of lessons, and each teacher's week, "
                "worked out from the classes they teach.")

    s += sec("Who does what in the Timetable")
    s += table(["Task", "Who"], [
        ["Set the bell schedule", "School administrators and the DOS"],
        ["Place lessons in a class's timetable", "School administrators and the DOS"],
        ["See lessons needing cover", "School administrators and the DOS; a teacher sees "
                                      "their own leave on their timetable"],
        ["View and download class and teacher timetables", "Everyone"],
    ], widths=[0.42, 0.58])

    s += sec("The bell schedule")
    s += para("The bell schedule says when the school day starts, how long a period is, "
              "how many periods there are and where the breaks fall. A school with "
              "Nursery, Primary and Secondary has one for each section, so each can "
              "have its own period length and day; a TVET school has one for all its "
              "levels. It belongs to the academic year: a new year starts from last "
              "year's.")
    s += steps([
        (f"Open {b('Timetable')}. Under {b('Bell schedule')}, click {b('Set up')} (or "
         f"{b('Edit')}) beside the section.",
         ["Until it is saved, the page starts from last year's schedule, another "
          "section's, or a typical day. Nothing is saved until you save."]),
        f"Fill in {b('Period length')} (the same every day, 15 to 120 minutes) and tick "
        f"the {b('Teaching days')}.",
        (f"Under {b('The usual day')}, set {b('Starts at')} and {b('Periods')}, and add "
         f"the breaks with {b('Add a break')}: a name, after which period, and how many "
         f"minutes. A day has at most six breaks.",
         [f"The {b('Preview')} shows each period's times and when the day ends."]),
        f"If a day runs differently, for example a shorter Friday, tick it under "
        f"{b('Days that run differently')} and change its start, periods and breaks. "
        f"{b('Reset to usual')} puts it back.",
        f"Click {b('Save bell schedule')}.",
    ])
    s += note("Changing a saved bell schedule moves every lesson to its period's new "
              "times. If a period or day disappears, the app lists the lessons in it and "
              f"asks first: {b('Save and remove')} removes them, {b('Keep editing')} goes "
              "back. A change that would put a teacher in two classes at once is "
              "refused, naming the teacher and both classes.", warn=True)
    s += shot("timetable-bell-schedule", "A section's bell schedule")

    s += sec("A class's timetable")
    s += para(f"Under {b('Class timetables')} on the Timetable page, click a class. Its "
              f"week shows a column for each teaching day, with every period's subject and "
              f"teacher, or {b('Free')}, and the breaks.")
    s += steps([
        "Click a period.",
        (f"Choose the {b('Subject')} and, if you wish, the {b('Teacher')}.",
         ["The subjects are those of the class's level, from Studies.",
          "The teachers are listed in three groups: the teacher of that subject for the "
          "level, staff posted to the class for it, then other teaching staff. The "
          "subject's teacher is chosen for you until you pick one yourself.",
          "A teacher already teaching another class at that time is marked "
          "<b>busy</b>, with the class, and cannot be chosen."]),
        f"Click {b('Add lesson')}.",
    ])
    s += para(f"Click a lesson to change it ({b('Save')}) or take it out "
              f"({b('Remove lesson')}). Only the current academic year's timetables can be "
              f"changed.")
    s += sub("Subjects this week")
    s += para("Under the week, each subject shows how many periods it has been given. "
              f"When a subject has {b('Periods a week (optional)')} set (on the subject, "
              f"under Studies), it shows for example <b>5 of 6</b>: green when the number is "
              f"met, amber when short, red when over.")
    s += shot("timetable-class", "A class's week")

    s += sec("Teacher timetables")
    s += para(f"Under {b('Teacher timetables')}, click a teacher to see their week: each "
              f"day's lessons by time, with the class, subject and period, and how many "
              f"lessons and hours they teach a week. Click a lesson to open its class. A "
              f"teacher's week is worked out from the class timetables, so it is never "
              f"typed in twice.")
    s += para(f"A teacher signed in with their own login finds {b('Your timetable')} at the "
              f"top of the Timetable page.")

    s += sec("Leave and cover")
    s += para(f"For school administrators and the DOS, the Timetable page shows "
              f"{b('Lessons needing cover')} when a teacher with lessons is away:")
    s += bullets([
        f"{b('Today')}: today's lessons whose teacher is away, by time.",
        f"{b('Away')}: approved leave in the next 14 days, with the lessons it takes the "
        f"teacher from, and staff marked On leave on their record.",
    ])
    s += para("It comes from the leave approved under Staff, and from a staff member's "
              "status. A class's timetable marks a teacher away today as <b>on leave</b>, "
              "and a teacher's timetable shows their leave to them and to those who "
              "arrange cover; only the dates, never the type or reason.")
    s += note("School holidays are not known to the Timetable: lessons falling in them are "
              "counted too.")

    s += sec("Downloading timetables")
    s += bullets([
        f"On a class's or a teacher's timetable, {b('Download')} gives a PDF or an Excel "
        f"file. A class's PDF is its week as a grid, ready to print and pin up.",
        f"{b('Download')} beside {b('Class timetables')} or {b('Teacher timetables')} gives "
        f"every class's, or every teacher's, week in one file: one after another in the "
        f"PDF, a sheet each in Excel.",
    ])
    return s


def monitor_schools():
    s = chapter(9, "Managing schools",
                "The System Monitor's own pages, under Schools, are where schools are "
                "created and the system is run. School users never see them.")

    s += sec("The Schools page")
    s += para(f"After signing in, a System Monitor arrives at {b('Schools')}: figures for "
              f"the whole system, panels for SMS requests, the SMS provider, school "
              f"administrators, account links and System Monitors, and a card for each "
              f"school. Click a card to enter the school; {b('All schools')} at the top "
              f"of a school's pages comes back.")
    s += shot("system-schools", "The System Monitor's Schools page")

    s += sec("Creating a school")
    s += steps([
        f"Click {b('Create School')}.",
        (f"Under School details, fill in {b('School name')}, {b('Slug')} (filled in for "
         f"you), {b('Location')}, {b('Student ID prefix')}, {b('Classification')}, "
         f"{b('Sections')} and {b('Boarding')}.",
         ["The prefix (2 to 6 letters) starts every student ID, for example KHA20260001.",
          "Classification is General Education (with Nursery, Primary and/or "
          "Secondary) or TVET (Levels 3 to 5)."]),
        (f"Under School administrator, give the {b('Full name')} and an {b('Email')} "
         f"or {b('Mobile number')}.",
         ["If the email already has an account, it becomes the administrator and keeps "
          "its password."]),
        f"Click {b('Create school')}.",
    ])
    s += para("The school is created with its academic year, three terms and its "
              "administrator, whose account link is shown to copy and is emailed or "
              "texted to them.")
    s += note("A new school's SMS wallet is empty, so an account link for an "
              "administrator with only a phone cannot be texted until SMS are allocated. "
              f"Allocate SMS, then use {b('Send again')} under System links.")

    s += sec("A school's card")
    s += bullets([
        f"{b('Features')}: switch parts of the app off or on for the school. Students is "
        "always on. Off hides the part from the school and deletes nothing. With "
        "Messaging off, the school sends no SMS at all.",
        f"{b('Classification')}: change the school's classification or sections.",
        f"{b('Deleted')}: what System Monitors deleted in the school, with Restore.",
    ])
    s += note("Changing a classification so that some levels are no longer offered "
              "<b>permanently deletes</b> the classes at those levels, with their "
              "enrolments, teaching posts, subjects and marks. The dialog lists what will "
              "go and asks for the school's name to confirm. Students, their discipline "
              "and permissions are kept.", label="Important", warn=True)

    s += sec("SMS for schools")
    s += para(f"Under {b('Message requests')}:")
    s += bullets([
        f"{b('Approve')} a school's request (the number granted can be changed, with a "
        f"note to the school) or {b('Reject')} it with a reason.",
        f"{b('Allocate SMS')} adds SMS to a school's wallet without a request.",
        f"{b('Reduce SMS')} takes unused SMS back, with a reason the school sees.",
    ])
    s += sub("The SMS provider")
    s += para(f"The {b('SMS Provider')} panel shows which provider new messages from every "
              f"school go through, SwiftQom or Pindo, and switches between them. Messages "
              f"already sent keep being checked with the provider that sent them. While "
              f"Pindo is in use, schools cannot send failed texts again; System Monitors "
              f"still can.")

    s += sec("Answering Support messages")
    s += para(f"School users who are stuck write to the System Monitors from their own "
              f"pages. {b('Support')} at the top shows how many chats are waiting for an "
              f"answer; click it to open them. All System Monitors share the same list, "
              f"so anyone can answer.")
    s += bullets([
        "Chats still waiting come first, the longest wait at the top. Each shows who "
        "wrote, their school and role, and whether it is waiting, answered or done.",
        "Click a chat, write the answer and send it, with up to 3 images if they help. "
        "The user sees your name on the reply.",
        f"{b('Open page')} under a message goes to the page it was written from.",
        f"{b('Mark as done')} takes a chat off the waiting list when it needs no answer, "
        "such as a “Thank you”. If the user writes again, it waits again.",
        f"When a user has waited 5 minutes, {COMPANY} gets an email saying who is "
        "waiting, never what they wrote.",
    ])
    s += note("Messages disappear after 7 days even if nobody has answered. After 5 days "
              "the waiting time turns red and says “Disappears soon”.",
              label="Important", warn=True)
    s += shot("support-monitor", "The System Monitors' Support page")

    s += sec("Accounts")
    s += bullets([
        f"{b('School administrators')}: every administrator, with whether they have set "
        f"their password, and {b('Reset password')}.",
        f"{b('System links')}: every account link not yet used. {b('Copy')} it, "
        f"{b('Send again')} by email or SMS, issue a {b('New link')} (the old one stops "
        f"working), or delete it.",
        f"{b('System Monitors')}: {b('Add System Monitor')} by email, "
        f"{b('Deactivate')} or reactivate one, or reset their password. Nobody can switch "
        f"off their own access.",
    ])

    s += sec("Service Agreement and Finances")
    s += bullets([
        f"{b('Service Agreement')} downloads the blank agreement between {COMPANY} and a "
        f"school, ready to fill in.",
        f"{b('Finances')} records the system's costs ({b('Add cost')}: one-time, monthly "
        f"or yearly) and revenue ({b('Record revenue')}, optionally from a school), with "
        f"totals per four-month period (Sep–Dec, Jan–Apr, May–Aug) and per school year.",
    ])

    s += sec("Invoices to schools")
    s += para(f"{b('Finances')} → {b('Invoices')} lists every invoice given to a school, "
              f"with what is {b('Outstanding')}, {b('Overdue')} and {b('Paid')}. Filter by "
              "status or by school.")
    s += steps([
        f"Click {b('New invoice')}, choose the school and, if it is for one, the term "
        "(the school's current term is chosen for you).",
        "Check the issue date (today) and the due date (30 days later).",
        "Type each line: what it is for, the quantity and the unit price in francs. "
        "The total is worked out as you type. Add a note if needed.",
        f"Click {b('Make invoice')}. It gets the next number, such as INV-2026-0001.",
    ])
    s += bullets([
        f"{b('PDF')} opens the invoice to print or send. It carries the company's TIN, "
        "the bank details, and the invoice number as the payment reference.",
        f"{b('Mark paid')} records the date it was paid; {b('Undo paid')} takes it back. "
        f"This does not record revenue: use {b('Record revenue')} on Finances as well.",
        "The pencil button changes any invoice at any time (its number stays); "
        f"the history button (a clock) shows every change and who made it. {b('Remove')} takes it "
        "off the list, and its number is never used again.",
        f"{b('Download PDF')} gives the list as shown, with the filters.",
        f"The school's administrators see their own invoices on their {b('Settings')} "
        "page, read only, each with its PDF.",
    ])
    return s


def monitor_inside():
    s = chapter(10, "Inside a school",
                "A System Monitor can do everything a school administrator can, in "
                "every school, and a few things only a System Monitor can.")

    s += sec("Viewing a school as its users see it")
    s += steps([
        "Inside a school, click your name at the top right.",
        f"Under {b('View school as')}, choose {b('School Administrator')} or "
        f"{b('Staff')}.",
    ])
    s += para(f"The pages then show what that role sees, under a banner saying so. "
              f"Anything changed is still saved as you. {b('Back to my view')} returns to "
              f"{b('System Monitor (me)')}.")

    s += sec("Deleting and restoring")
    s += para(f"Only System Monitors delete, and nothing is lost: {b('Delete student')} "
              f"(on a student's profile), {b('Delete staff member')} (on a staff profile) "
              f"and the bin icon on a discipline violation hide the record everywhere. "
              f"The school card's {b('Deleted')} page lists them, with {b('Restore')}.")
    s += bullets([
        "A deleted student leaves their class; restored, they come back with no class.",
        "A deleted staff member's login loses access to the school and their posts end. "
        "The school's only active administrator cannot be deleted.",
        "A deleted violation's points are given back at once, and taken again if it is "
        "restored.",
    ])

    s += sec("Importing students")
    s += para(f"{b('Import Excel')} on the Students List or a class imports students "
              f"from a file (see Students). Click {b('Check file')} to check it, then "
              f"{b('Import')} once every row is valid.")
    return s


def discipline():
    s = chapter(6, "Discipline",
                "Discipline tracks each student's conduct as points. Every student starts "
                "each term on 40 points; each violation recorded against them deducts "
                "some. Scores are always worked out from the records, never typed in, so "
                "they are always up to date.")

    s += sec("How points work")
    s += bullets([
        "Every student starts every term on <b>40 points</b>. A new term starts again "
        "at 40; earlier terms keep their own scores.",
        "Each violation has a normal number of points it deducts, set by the school. "
        "Whoever records it may lower the deduction (down to 0) but never raise it.",
        "A score never goes below 0.",
        "Scores are coloured: green when high, amber when getting low, red below half.",
    ])

    s += sec("The Discipline dashboard")
    s += para(f"Open {b('Discipline')} from the menu. At the top are four figures: "
              f"{b('Total Students')}, {b('Average Discipline Points')}, "
              f"{b('Total Violations')} this term and {b('Students with Deductions')}. "
              f"Below them, a card for each class shows its average points and how many "
              f"of its students have lost points. Click a class card to open its "
              f"discipline roster.")
    s += shot("discipline-dashboard", "The Discipline dashboard with its class cards")
    s += sub("Changing the current term")
    s += who("School administrators.")
    s += steps([
        f"On the Discipline dashboard, click {b('Change Term')}.",
        f"Choose the {b('Term')} and click {b('Change term')}.",
    ])
    s += note("Changing the term changes no record. Everyone simply starts the new term "
              "on 40 points, and the earlier term keeps its scores.")

    s += sec("A class's discipline roster")
    s += para("A class's roster lists its students with the lowest points first, so the "
              "students who need attention are at the top. It shows each student's "
              "points, the points deducted and the number of violations this term, and "
              "the class average. Click a student to open their discipline page.")

    s += sec("A student's discipline page")
    s += para(f"This page shows the student's {b('Current points')}, the "
              f"{b('Starting points')} (40) and the {b('Total deducted')} this term. "
              f"If the student has been in the school for more than one term, "
              f"{b('Across terms')} shows each term's score. The "
              f"{b('Violation history')} lists every violation this term: date, "
              f"violation, points deducted, who recorded it, notes and whether Parent 1 "
              f"was texted.")
    s += shot("discipline-student", "A student's discipline page and violation history")

    s += sec("Recording a violation")
    s += who("Every school administrator and staff member.")
    s += steps([
        f"Open the student's discipline page (from the class roster, or by searching "
        f"for the student in the header) and click {b('Record Violation')}.",
        f"Choose the {b('Violation')}. Only the school's active violations are listed, "
        f"each with the points it normally deducts.",
        (f"Check {b('Points to deduct')}. It is filled in with the normal deduction.",
         ["You may lower it, down to 0, for example for a first offence.",
          "You cannot raise it above the normal deduction."]),
        (f"Set the {b('Date')} the violation happened. It cannot be in the future.",
         ["The term is worked out from the date."]),
        f"Add {b('Notes (optional)')} if useful, up to 500 characters.",
        (f"To inform the parent, tick {b('Text Parent 1')}.",
         ["This sends one SMS from the school's wallet, giving the violation, the points "
          "deducted and the points left this term.",
          "The box cannot be ticked when the student has no Parent 1 phone number."]),
        f"Click {b('Record')}.",
    ])
    s += para("A message confirms the deduction and the student's new score, for "
              "example <i>“Recorded. 2 points deducted — now on 38 / 40.”</i> If the SMS "
              "could not be sent, the violation is still recorded and the message says "
              "why the parent was not texted.")
    s += shot("discipline-record-violation", "The Record a violation dialog")
    s += note("The standard SMS to the parent is written in Kinyarwanda and ends with "
              "a “Tel:” line carrying the phone number of the person who sent it "
              "(or a school administrator's number when they have none).")

    s += sub("Seeing and changing the SMS before it goes")
    s += who("School administrators and Discipline managers.")
    s += para(f"Under the ticked {b('Text Parent 1')} box, click "
              f"{b('See and edit the SMS')}. The exact text appears in the "
              f"{b('SMS to Parent 1')} box. Change the words if needed; the “Tel:” line "
              f"is added automatically. An edited text may use up to 3 SMS, and a "
              f"warning appears once it is longer than one SMS (160 characters). "
              f"{b('Start again from the form')} brings back the standard text. Staff "
              f"always send the standard text.")

    s += sec("Correcting a violation")
    s += who("Whoever recorded it, school administrators, Discipline managers and System Monitors, and only "
             "while the violation's term is the current term.")
    s += steps([
        "In the student's violation history, click the pencil next to the violation.",
        (f"Change the {b('Violation')}, {b('Points to deduct')}, {b('Date')} or "
         f"{b('Notes (optional)')}.",
         ["The date must stay inside the current term and not be after today."]),
        (f"If Parent 1 was texted about it before, you may tick "
         f"{b('Text Parent 1 the corrected details')}.",
         ["The correction is marked as such and may take one or two SMS."]),
        f"Click {b('Save')}.",
    ])
    s += para(f"An edited violation shows {b('Edited')} under its name. Click it to see "
              f"who recorded it, and each change made since: who made it, when, and the "
              f"value before and after.")
    s += note("If two people edit the same violation at once, the second one is told "
              "<i>“Someone else changed this record just now.”</i> Close the dialog and "
              "open it again to see the change.")

    s += sec("Texts to parents about violations")
    s += para("The Parent SMS column of the violation history shows what happened to the "
              "latest text:")
    s += table(["Shown", "Meaning"], [
        ["Sending", "The text is being sent."],
        ["Accepted", "The SMS provider has taken the text but has not yet confirmed it "
                     "reached the phone."],
        ["Delivered", "Confirmed on the parent's phone."],
        ["Failed", "It did not reach the parent. A failed text is not charged."],
        ["Not texted", "Nobody chose to text the parent about this violation."],
    ], widths=[0.22, 0.78])
    s += bullets([
        f"{b('Check')} (on an Accepted text) asks the SMS provider whether it has arrived. "
        "Each text is also checked automatically shortly after it is sent.",
        f"{b('Text again')} (on a Failed text) sends the same words again, to the Parent 1 "
        "number now on the student's record. It is charged again.",
        f"{b('View SMS')} (school administrators and Discipline managers) shows every text sent about the "
        "violation, exactly as sent, with who sent it, when, to which number, and why "
        "any failed.",
    ])

    s += sec("The red line and decisions")
    s += para("A school can set a red line: the points a student must not go under in a "
              "term. A student below it needs a decision by the school, for example "
              "summoning the parents, a suspension, or a definitive suspension. Each "
              "school writes its own list of decisions.")
    s += sub("Setting the red line")
    s += who("School administrators, Discipline managers and System Monitors. Everyone can see it.")
    s += steps([
        f"Click {b('Manage violations')} on the Discipline dashboard.",
        f"In the {b('Red line')} box, click {b('Set red line')} (or {b('Change')}).",
        (f"Tick {b('Use a red line')} and enter the points, from 1 to 39.",
         ["A student on the line is fine; one under it is below.",
          "Untick the box to switch the red line off."]),
        f"Click {b('Save')}.",
    ])
    s += sub("The school's decisions")
    s += who("School administrators, Discipline managers and System Monitors manage them; everyone can see them.")
    s += para(f"Under the red line, the {b('Decisions')} section lists what the school "
              f"can decide. Click {b('Add decision')}, give it a name and an optional "
              f"description, and tick what it does:")
    s += bullets([
        f"{b('Needs dates')}: whoever takes it enters a start and an end date, as for "
        "a suspension.",
        f"{b('Expels the student')}: taking it sets the student to Expelled and takes "
        "them out of their class.",
    ])
    s += para("A decision no longer used can be retired, and restored later. Decisions "
              "are never deleted, so those already taken keep their names.")
    s += sub("Violations that come with a decision")
    s += para(f"A violation can come with one of the school's decisions, on top of its "
              f"points: when editing it under {b('Manage violations')}, choose "
              f"{b('Comes with a decision')}. Recording it still deducts its points, and also "
              f"proposes that decision: the student shows {b('Needs a decision')}, even "
              f"above the red line or with no red line at all. On the student's discipline "
              f"page, each such violation has its own {b('Take a decision')}, opening on the "
              f"proposed decision; an administrator confirms it or chooses another. Anyone "
              f"who records violations can record these; the Record violation form says "
              f"which decision will be proposed.")
    s += sub("Who needs a decision")
    s += para(f"The Discipline dashboard lists the students below the red line, those "
              f"who {b('Need a decision')} first, and each class card says how many need "
              f"one. On a class roster, the students show {b('Needs a decision')} or "
              f"{b('Decision taken')}. A student needs a decision again if they lose "
              f"more points after one was taken in the same term.")
    s += sub("Taking a decision")
    s += who("School administrators, Discipline managers and System Monitors.")
    s += steps([
        f"Open the student's discipline page. Above their points, a box says the "
        f"student is below the red line. Click {b('Take a decision')}.",
        f"Choose the {b('Decision')}. If it needs dates, enter {b('From')} and "
        f"{b('To')} (DD/MM/YYYY).",
        f"Add {b('Notes (optional)')}. Notes stay in the school; they are never texted.",
        (f"To inform the parent, tick {b('Text Parent 1')}.",
         ["One SMS from the school's wallet, giving the decision, its dates and the "
          "points left. School administrators can see and change it first, as for a "
          "violation."]),
        f"Click {b('Record decision')}. For a decision that expels, the button reads "
        f"{b('Expel')} and the student's name, and a warning explains what happens.",
    ])
    s += para(f"The student's page lists every decision taken for them under "
              f"{b('Decisions')}: the term, its dates, the points then, who decided, the "
              f"notes, and the text to Parent 1 with {b('Check')}, {b('Text Parent 1')} "
              f"or {b('Text again')}, and {b('View SMS')}.")
    s += sub("An expelled student")
    s += bullets([
        "Their status is Expelled, shown on their pages, and they are no longer in a class.",
        "They cannot be enrolled in a class or given new violations. Their history stays, "
        "and they can still be found with the student search.",
        "Expelled cannot be chosen when editing a student; only a decision sets it.",
        "They are listed under the roster of the class they were expelled from, on its "
        "Students, Discipline and Studies pages, in their own section. They are not "
        "counted in the class: from the term they were expelled in, they are left out of "
        "its marks, results and report cards.",
    ])
    s += sub("Undoing an expulsion")
    s += who("School administrators, Discipline managers and System Monitors.")
    s += para(f"Click {b('Undo expulsion')}: on the student's discipline page, on their "
              f"profile next to the Expelled badge, or on their row in the class's "
              f"Expelled list. Confirm. The student gets back the status they had before "
              f"and goes back into the class they were expelled from. If that class is "
              f"full, or they are already in another class this year, the status still "
              f"comes back and the message says to enrol them by hand. The decision that "
              f"expelled them is deleted and kept on record.")
    s += sub("Deleting a decision")
    s += who("School administrators, Discipline managers and System Monitors.")
    s += para("Click the bin next to the decision and confirm. The decision no longer "
              "counts, and if the student is still below the red line they need a "
              "decision again. Deleting a decision that expelled the student does the "
              "same as Undo expulsion. The deleted decision is kept on record.")

    s += sec("Downloading discipline reports")
    s += para(f"Every Discipline page has a {b('Download')} button offering PDF and Excel:")
    s += table(["Page", "What you get"], [
        ["Dashboard", "The discipline summary and every class's average."],
        ["A class's roster", "The class's points for the current term."],
        ["A student's page", f"Under {b('PDF report for')}: the student's discipline report "
                             f"for any term that has begun, ready to print, with the "
                             f"decisions taken that term. "
                             f"{b('Excel (current term)')}: this term's records, and "
                             f"every decision taken for the student."],
        ["Violations", "The list of violations the school uses."],
    ], widths=[0.25, 0.75])

    s += sec("Managing the list of violations")
    s += who("School administrators, System Monitors, Discipline managers, and staff whose staff record is "
             "Matron or Patron manage it; everyone can view and download it.")
    s += para(f"Click {b('Manage Violations')} on the Discipline dashboard. Each "
              f"violation has a name, a category, the points it deducts and an optional "
              f"description, and shows how many times it has been recorded.")
    s += steps([
        f"Click {b('Add Violation')}, or the pencil next to an existing one.",
        (f"Fill in {b('Violation')} (its name), {b('Category')}, {b('Points deducted')} "
         f"and {b('Description (optional)')}.",
         ["Categories: Attendance, Uniform, Academic, Behaviour, Property, Other.",
          "Points deducted: from 1 to 40."]),
        f"Click {b('Add violation')} or {b('Save changes')}.",
    ])
    s += note("Changing a violation's points affects only violations recorded from then "
              "on; points already deducted stay as they were. A violation that is no "
              "longer used can be retired with the button on its row (and restored "
              "later). Violations are never deleted, so past records keep their names.")
    return s


def permissions():
    s = chapter(7, "Permissions",
                "Permissions records students allowed to leave the school: where they "
                "are going, why, when they leave and when they are due back. Everyone "
                "can see at a glance who is out and who is late coming back.")

    s += sec("The Permissions page")
    s += para(f"At the top: {b('Out Now')}, {b('Overdue')}, {b('Not Left Yet')} and "
              f"{b('Granted Today')}. The buttons {b('All')}, {b('Out')}, {b('Overdue')}, "
              f"{b('Not left yet')} and {b('Returned')} filter the list. Each permission "
              f"shows the date, student, where they are going, the reason, when they "
              f"leave, when they are due back, who granted it and its status.")
    s += para("The status is worked out from the clock, so it changes by itself:")
    s += table(["Status", "When"], [
        ["Not left yet", "Before the time the student leaves."],
        ["Out", "Between leaving and the time they are due back."],
        ["Overdue", "Past the time they were due back, and not yet confirmed back. "
                    "The “Back by” time is shown in red."],
        ["Returned", "Someone confirmed they are back. “Returned late” when confirmed "
                     "after the time they were due."],
    ], widths=[0.22, 0.78])
    s += shot("permissions-list", "The Permissions page")

    s += sec("Granting permission to leave")
    s += who("Every school administrator and staff member. The permission is recorded "
             "under your name.")
    s += steps([
        f"Click {b('Grant Permission')}.",
        (f"Under {b('Student')}, type at least two letters of the student's name or "
         f"their student ID, and choose the student.",
         ["Only active students can be chosen."]),
        f"Fill in {b('Going to')} (for example a hospital) and the {b('Reason')}.",
        (f"Set {b('Leaves')} and {b('Back by')}, as a date and time.",
         ["Times are Kigali time. The return must be after the departure."]),
        (f"To inform the parent, tick {b('Text Parent 1')}.",
         ["One SMS from the school's wallet, giving where the student is going, when, "
          "why, and when they are due back.",
          f"School administrators can click {b('See and edit the SMS')} to change it."]),
        f"Click {b('Grant permission')}.",
    ])
    s += para(f"The confirmation offers {b('Print slip')}. If the SMS could not be sent, "
              f"the permission still stands and the message says why.")
    s += shot("permissions-grant", "The Grant permission to leave dialog")

    s += sec("The permission slip")
    s += para(f"Click {b('Slip')} on any permission (or {b('Print slip')} straight after "
              f"granting it). An A5 slip opens, ready to print, with the student, "
              f"destination, reason, times and who granted it, and spaces for the gate to "
              f"sign and time the student out and back in. The student can carry it.")
    s += shot("permissions-slip", "A printed permission slip")

    s += sec("Confirming a student is back")
    s += who("Every school administrator and staff member.")
    s += steps([
        f"Find the permission (the {b('Out')} or {b('Overdue')} filter helps) and click "
        f"{b('Returned')}.",
        f"Click {b('Mark as returned')}. The time and your name are recorded.",
    ])
    s += note("A return cannot be undone, and a student who has not left yet cannot be "
              "marked as returned.", warn=True)

    s += sec("Texting the parent later")
    s += para(f"If Parent 1 was not texted when the permission was granted, or the text "
              f"failed, the permission shows {b('Text Parent 1')} (or {b('Text again')}). "
              f"Click it and then {b('Send text')}. As for violations, {b('Check')} asks "
              f"whether a text has arrived and {b('View SMS')} (administrators) shows "
              f"exactly what was sent.")

    s += sec("Downloading the list")
    s += para(f"{b('Download')} gives the list as PDF or Excel, filtered as it is on "
              f"screen (for example only students who are out).")
    return s


def messaging():
    s = chapter(8, "Messaging",
                "Messaging sends SMS to parents: a message to the parents of the "
                "students you choose, by class or one family at a time, and shows "
                "whether each one arrived. SMS are paid from the school's message "
                "wallet.")
    s += who("School administrators. Staff do not see Messaging. (Staff can still text "
             "parents about a violation or a permission, from those pages.)")

    s += sec("The message wallet")
    s += para(f"The {b('Message wallet')} card shows how many SMS the school has left, "
              f"how many it has been given and how many it has used. Every SMS the "
              f"school sends, including texts about violations and permissions, comes "
              f"out of this wallet.")
    s += bullets([
        "<b>One SMS</b> holds up to 160 characters. A longer message is sent in parts "
        "(153 characters each) and every part counts as one SMS. A message may use at "
        "most 3 SMS per parent.",
        "<b>A failed SMS is not charged</b>: it is given back to the wallet, even when "
        "the provider first accepted it and later reported it undelivered. Sending it "
        "again is charged again.",
        "When the wallet is empty, no SMS can be sent at all, including texts about "
        "violations and permissions.",
    ])
    s += sub("Asking for more SMS")
    s += steps([
        f"Click {b('Request messages')}.",
        f"Enter the {b('Number of SMS')} and, if you wish, a {b('Reason (optional)')}.",
        f"Click {b('Send request')}. The System Monitor approves or rejects it; the "
        f"outcome appears under {b('Message requests')}.",
    ])
    s += note("A school can have only one request waiting at a time. The System Monitor "
              "may also add SMS (“Allocated”) or take unused ones back (“Reduced”) "
              "without a request; these appear in the same list.")
    s += shot("messaging-wallet", "The Messaging page with the message wallet")

    s += sec("Sending a message to parents")
    s += steps([
        f"Click {b('New message')}.",
        (f"Write the {b('Message')}. It starts with the school's name.",
         ["The counter shows the characters and the number of SMS per parent.",
          "A line “Tel:” with your phone number (or an administrator's) is added at the "
          "end automatically, and counts toward the length.",
          "A warning appears when the message will take more than one SMS per parent, "
          "with what it will cost."]),
        (f"Under {b('Recipients')}, choose the students whose parents should receive it.",
         [f"Search by student, ID, parent or number, or pick a class from the list "
          f"({b('All classes')}, a class, or {b('Not enrolled')}).",
          "The box at the top of the list chooses every student shown.",
          "Your choices are kept when you change the class or the search, so you can "
          "choose Senior 1, switch to Senior 2 and choose more.",
          f"{b('With a number only')} hides students with no Parent 1 number."]),
        (f"Check the summary on the right: how many parents will receive it, siblings "
         f"sharing a number, students skipped, and the SMS it will take from the wallet.",
         ["Each phone number is texted once, even when siblings share it.",
          "One message can reach at most 500 parents."]),
        f"Click {b('Review and send')}, check the message, and click {b('Send now')}.",
    ])
    s += note("A message cannot be recalled once it is sent.", warn=True)
    s += shot("messaging-new", "Writing a message and choosing recipients")

    s += sec("Following a message")
    s += para("After sending, the message's page shows every parent, the student, the "
              "number and the status. The page updates on its own while sending.")
    s += table(["Status", "Meaning"], [
        ["Sending", "Not known yet whether it went out."],
        ["Accepted", "The SMS provider has taken it; not yet confirmed on the phone."],
        ["Delivered", "Confirmed on the parent's phone."],
        ["Failed", "It did not arrive; the reason is shown. Not charged."],
    ], widths=[0.22, 0.78])
    s += bullets([
        f"{b('Check')} asks the provider about one Accepted message. Messages are also "
        f"checked automatically after sending.",
        f"{b('Retry failed (N)')} sends the same message again to the parents it failed "
        f"to reach. Those it already reached are not texted twice.",
        f"{b('Download')} gives the delivery report as PDF or Excel.",
    ])

    s += sec("The Messaging page")
    s += bullets([
        f"{b('Accepted')}, {b('Delivered')} and {b('Failed')} count messages by their "
        "latest attempt, so a message that failed and then got through counts as "
        "delivered. Failed counts the last 7 days.",
        f"{b('Check all (N)')} checks every message still Accepted, up to 100 at a press.",
        f"{b('History')} lists the messages sent, with who sent each and its outcome.",
        f"{b('Failed discipline texts')} lists texts about violations that did not reach "
        f"the parent in the last 7 days, with why. {b('Text again')} resends one; "
        f"{b('Send all again (N)')} resends them all, each to the number now on the "
        f"student's record.",
    ])
    s += note("At times the System Monitor may pause sending failed texts again (for "
              "example while a backup SMS provider is in use). The Text again, Retry "
              "failed and Send all again buttons are then hidden; ask your System "
              "Monitor if a text must go again.")
    return s


def story():
    s = cover() + contents()
    s += getting_started()
    s += students()
    s += staff()
    s += studies()
    s += timetable()
    s += discipline()
    s += permissions()
    s += messaging()
    if not SCHOOLS_ONLY:
        s += part("", "For System Monitors",
                  f"Chapters 9 and 10 are for {COMPANY}'s System Monitors, who run the "
                  f"system for every school.")
        s += monitor_schools()
        s += monitor_inside()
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
    c.drawString(LM, 10 * mm, f"{APP} User Guide  ·  {COMPANY}  ·  Tel {PHONE}")
    c.drawRightString(W - RM, 10 * mm, f"Page {doc.page} of {TOTAL[0] or '?'}")
    c.restoreState()


class Guide(BaseDocTemplate):
    def afterFlowable(self, flowable):
        if isinstance(flowable, Heading):
            self.canv.bookmarkPage(flowable.toc_key)
            self.canv.addOutlineEntry(flowable.toc_text, flowable.toc_key,
                                      level=flowable.toc_level, closed=True)
            self.notify("TOCEntry", (flowable.toc_level, flowable.toc_text,
                                     self.page, flowable.toc_key))


def build(path):
    doc = Guide(path, pagesize=A4, leftMargin=LM, rightMargin=RM, topMargin=TM,
                bottomMargin=BM, title=f"{APP} - User Guide", author=COMPANY,
                subject="User Guide", creator=COMPANY)
    frame = Frame(LM, BM, CW, H - TM - BM, leftPadding=0, rightPadding=0,
                  topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate("cover", frames=[frame]),
                          PageTemplate("main", frames=[frame], onPage=furniture)])
    _keys[0] = 0
    doc.multiBuild(story())
    return doc.page


# Built twice: the first pass counts the pages for "Page x of y".
TOTAL[0] = build(OUT)
TOTAL[0] = build(OUT)
print("pages:", TOTAL[0])
