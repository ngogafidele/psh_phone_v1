"""Prime School Hub - Service Agreement (fillable PDF).

Run:  python service-agreement.py Prime-School-Hub-Service-Agreement.pdf
Needs reportlab, svglib and Pillow. /system/contract serves the PDF this writes.
The two logos are read from public/images, so a new logo there shows up on
the next rebuild. The company stamp (public/images/invoice/stamp.png, as
prepared for the invoices) is laid over the Managing Director's signature.

Layout: Part A is the school's own subscription (parties, modules, fees), Part
B the terms that apply to every school, Part C the signatures.
"""
import sys
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from svglib.svglib import svg2rlg
from reportlab.platypus import (
    BaseDocTemplate, CondPageBreak, Flowable, Frame, KeepTogether, PageTemplate,
    Paragraph, Spacer, Table, TableStyle,
)

OUT = sys.argv[1] if len(sys.argv) > 1 else "contract.pdf"
IMAGES = Path(__file__).resolve().parent.parent / "public" / "images"
APP = "Prime School Hub"
COMPANY = "Prime Systems Hub Ltd"
ADDRESS = "Kigali, Kacyiru"
PHONE = "0784367938"
# Who signs for the company. The date is left for them to fill in.
SIGNATORY = "Ndayisenga Aime"
SIGNATORY_TITLE = "Managing Director"

# Inked for paper (as lib/pdf/print-style.ts is for the app's PDFs): black
# body text, a dark grey that still prints solid for labels and notes, lines
# dark enough to survive a photocopy, and no type under 9pt.
NAVY = colors.HexColor("#1F3A5F")
TINT = colors.HexColor("#EEF2F7")
INK = colors.HexColor("#000000")
MUTED_HEX = "#374151"
MUTED = colors.HexColor(MUTED_HEX)
RULE = colors.HexColor("#4B5563")
LINE = colors.HexColor("#6B7280")

W, H = A4
LM = RM = 20 * mm
TM, BM = 16 * mm, 20 * mm
CW = W - LM - RM

SANS, SANS_B = "Helvetica", "Helvetica-Bold"

body = ParagraphStyle("body", fontName=SANS, fontSize=9.5, leading=13.2, textColor=INK,
                      alignment=TA_LEFT, spaceAfter=5)
term = ParagraphStyle("term", parent=body, leftIndent=9 * mm, firstLineIndent=-9 * mm,
                      spaceAfter=4)
lead = ParagraphStyle("lead", parent=body, fontSize=10, leading=14, textColor=MUTED,
                      spaceAfter=8)
eyebrow = ParagraphStyle("eyebrow", fontName=SANS_B, fontSize=9, leading=11,
                         textColor=MUTED)
title = ParagraphStyle("title", fontName=SANS_B, fontSize=24, leading=28, textColor=NAVY)
part = ParagraphStyle("part", fontName=SANS_B, fontSize=12, leading=15, textColor=NAVY,
                      spaceBefore=10, spaceAfter=2)
section = ParagraphStyle("section", fontName=SANS_B, fontSize=10, leading=13,
                         textColor=NAVY, spaceBefore=7, spaceAfter=3)
tiny = ParagraphStyle("tiny", fontName=SANS_B, fontSize=9, leading=11, textColor=MUTED)
cell = ParagraphStyle("cell", fontName=SANS, fontSize=9, leading=12, textColor=INK)
cellb = ParagraphStyle("cellb", parent=cell, fontName=SANS_B)
cellm = ParagraphStyle("cellm", parent=cell, textColor=MUTED, fontSize=9, leading=12)
head_cell = ParagraphStyle("headcell", parent=cell, fontName=SANS_B, fontSize=9,
                           textColor=colors.white)

_n = [0]


def _name(prefix):
    _n[0] += 1
    return f"{prefix}_{_n[0]}"


class Blank(Flowable):
    """A ruled line that is also a fillable text field."""

    def __init__(self, width=None, height=14):
        super().__init__()
        self.w, self.h0 = width, height

    def wrap(self, aw, ah):
        self.width, self.height = (self.w or aw), self.h0
        return self.width, self.height

    def draw(self):
        c = self.canv
        c.setStrokeColor(RULE)
        c.setLineWidth(0.8)
        c.line(0, 0.5, self.width, 0.5)
        c.acroForm.textfield(name=_name("f"), x=0, y=1.5, width=self.width,
                             height=self.height - 1.5, relative=True, borderWidth=0,
                             borderColor=None, fillColor=None, textColor=INK,
                             fontName=SANS, fontSize=9.5, forceBorder=False)


class Check(Flowable):
    """A fillable check box on its own."""

    SIZE = 9

    def wrap(self, aw, ah):
        self.width = self.height = self.SIZE
        return self.width, self.height

    def draw(self):
        self.canv.acroForm.checkbox(name=_name("c"), x=0, y=0, size=self.SIZE,
                                    relative=True, borderColor=NAVY,
                                    fillColor=colors.white, borderWidth=0.8,
                                    buttonStyle="check", textColor=INK,
                                    forceBorder=True)


def P(text, style=body):
    return Paragraph(text, style)


def field(label_text, width=None):
    """A small grey label with a fillable line beneath it."""
    t = Table([[P(label_text.upper(), tiny)], [Blank(width)]],
              colWidths=[width] if width else None)
    t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                           ("TOPPADDING", (0, 0), (-1, -1), 0),
                           ("BOTTOMPADDING", (0, 0), (-1, 0), 1),
                           ("BOTTOMPADDING", (0, 1), (-1, 1), 5)]))
    return t


def field_row(labels, width):
    """Several labelled fields side by side across `width`."""
    gap = 5 * mm
    each = (width - gap * (len(labels) - 1)) / len(labels)
    cols, cells = [], []
    for i, text in enumerate(labels):
        cells.append(field(text, each))
        cols.append(each)
        if i < len(labels) - 1:
            cells.append("")
            cols.append(gap)
    t = Table([cells], colWidths=cols, hAlign="LEFT")
    t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                           ("TOPPADDING", (0, 0), (-1, -1), 0),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    return t


def part_heading(letter, text, note=None):
    rule = Table([[""]], colWidths=[CW], rowHeights=[3])
    rule.setStyle(TableStyle([("LINEABOVE", (0, 0), (-1, -1), 1.4, NAVY)]))
    items = [CondPageBreak(40 * mm), Spacer(1, 4), rule,
             P(f"PART {letter}&nbsp;&nbsp;·&nbsp;&nbsp;{text}", part)]
    if note:
        items.append(P(note, ParagraphStyle("pn", parent=body, textColor=MUTED,
                                            spaceAfter=4)))
    return items


def logo(filename, size):
    """
    An SVG logo as vector artwork, trimmed to what is drawn and scaled to fit
    a `size` square. Each logo sits on a full-tile white background; that
    rectangle is left out, or the trim would keep the whole tile and the
    artwork would come out small inside its own margin.
    """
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
    # Move the artwork's corner to the origin, then scale it into place.
    drawing.translate(-x0 * scale, -y0 * scale)
    drawing.scale(scale, scale)
    drawing.width, drawing.height = (x1 - x0) * scale, (y1 - y0) * scale
    return drawing


def signature_image(max_width, max_height):
    """
    The company signatory's signature, from a phone photo of blue ink on
    paper. Only the ink is kept: the paper, its shading and anything showing
    through from the back become transparent, so the signature sits on the
    page like ink rather than as a grey photo. Cropped to the ink and scaled
    to fit inside `max_width` x `max_height`, keeping its proportions.
    """
    import io

    from PIL import Image as PILImage, ImageChops
    from reportlab.platypus import Image

    photo = PILImage.open(IMAGES / "signature.jpeg").convert("RGB")
    r, _, b = photo.split()
    # Ink is markedly bluer than it is red; paper and grey show-through are
    # not. Opacity rises with the difference, so the stroke edges stay soft.
    alpha = ImageChops.subtract(b, r, offset=-35).point(lambda v: min(255, v * 5))
    ink = PILImage.new("RGBA", photo.size, (24, 48, 150, 0))
    ink.putalpha(alpha)
    ink = ink.crop(alpha.point(lambda v: 255 if v > 40 else 0).getbbox())

    png = io.BytesIO()
    ink.save(png, format="PNG")
    png.seek(0)

    scale = min(max_width / ink.width, max_height / ink.height)
    flowable = Image(png, width=ink.width * scale, height=ink.height * scale)
    flowable.hAlign = "LEFT"
    return flowable


# The company stamp, used as prepared for the invoices (scripts/invoice-images.mjs):
# already only its blue ink on a transparent background, so it is not inked again.
STAMP = IMAGES / "invoice" / "stamp.png"


class Stamped(Flowable):
    """
    The signature with the company stamp over it, set a little tilted, as a
    stamp lands on a signed page. The signature sits at the bottom left, on the
    line; the stamp is centred on it and drawn after it, so it lies on top.
    Without the stamp file, only the signature is drawn.
    """

    def __init__(self, signature, width, height, stamp_height):
        super().__init__()
        self.signature = signature
        self.width = width
        self.height = height
        self.stamp_height = stamp_height

    def wrap(self, aw, ah):
        return self.width, self.height

    def draw(self):
        from reportlab.lib.utils import ImageReader

        c = self.canv
        sig_w, sig_h = self.signature.wrap(self.width, self.height)
        self.signature.drawOn(c, 0, 0)
        if not STAMP.exists():
            return

        stamp = ImageReader(str(STAMP))
        iw, ih = stamp.getSize()
        # The stamp starts halfway along the signature and runs to its right,
        # made smaller if needed to stay inside the box.
        left = sig_w / 2
        sh = self.stamp_height
        sw = sh * iw / ih
        if sw > self.width - left:
            sw = self.width - left
            sh = sw * ih / iw
        cx = left + sw / 2
        cy = min(max(sig_h / 2, sh / 2), self.height - sh / 2)
        c.saveState()
        c.translate(cx, cy)
        c.rotate(4)
        c.drawImage(stamp, -sw / 2, -sh / 2, width=sw, height=sh, mask="auto")
        c.restoreState()


TOTAL = [0]


def furniture(c, doc):
    c.saveState()
    c.setStrokeColor(LINE)
    c.setLineWidth(0.6)
    c.line(LM, 14 * mm, W - RM, 14 * mm)
    c.setFont(SANS, 9)
    c.setFillColor(MUTED)
    c.drawString(LM, 10 * mm, f"{APP} Service Agreement  ·  {COMPANY}, {ADDRESS}  ·  Tel {PHONE}")
    c.drawRightString(W - RM, 10 * mm, f"Page {doc.page} of {TOTAL[0] or '?'}")
    c.restoreState()


def letterhead():
    """The company's mark and name on the left, the product's mark on the right."""
    size = 17 * mm
    company = Table([[P(f"<b>{COMPANY}</b>", ParagraphStyle(
                        "co", fontName=SANS_B, fontSize=14, leading=17, textColor=NAVY))],
                     [P(f"{ADDRESS}&nbsp;&nbsp;·&nbsp;&nbsp;Tel {PHONE}", cellm)]])
    company.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0),
                                 ("TOPPADDING", (0, 0), (-1, -1), 0),
                                 ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))
    mark = Table([[logo("prime-systems-hub-logo.svg", size), company,
                   logo("prime-school-hub-logo.svg", size)]],
                 colWidths=[size + 4 * mm, CW - 2 * size - 4 * mm, size])
    mark.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                              ("ALIGN", (-1, 0), (-1, 0), "RIGHT"),
                              ("LEFTPADDING", (0, 0), (-1, -1), 0),
                              ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                              ("TOPPADDING", (0, 0), (-1, -1), 0),
                              ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    return mark


def title_block():
    ref = Table([[field("Agreement no.", 38 * mm)], [field("Date", 38 * mm)]])
    ref.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0),
                             ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                             ("TOPPADDING", (0, 0), (-1, -1), 0),
                             ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    words = Table([[P(APP.upper(), eyebrow)], [P("Service Agreement", title)]])
    words.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("TOPPADDING", (0, 0), (-1, -1), 0),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))
    t = Table([[words, ref]], colWidths=[CW - 40 * mm, 40 * mm])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "BOTTOM"),
                           ("LEFTPADDING", (0, 0), (-1, -1), 0),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                           ("TOPPADDING", (0, 0), (-1, -1), 0),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    return t


def parties():
    """Provider and school side by side, each in its own tinted panel."""
    pad = 4 * mm
    half = (CW - 4 * mm) / 2
    inner = half - 2 * pad

    provider = [
        [P("THE PROVIDER", eyebrow)],
        [P(f"<b>{COMPANY}</b>", ParagraphStyle("pv", parent=cell, fontSize=10.5,
                                               leading=14))],
        [P(f"A company registered in the Republic of Rwanda, owner and operator of "
           f"{APP}.", cell)],
        [Spacer(1, 3)],
        [P(f"<font color='{MUTED_HEX}'>Address</font>&nbsp;&nbsp;{ADDRESS}", cell)],
        [P(f"<font color='{MUTED_HEX}'>Telephone</font>&nbsp;&nbsp;{PHONE}", cell)],
        [Spacer(1, 3)],
        [P(f"Called <b>“{COMPANY}”</b>, “we” or “us” in this agreement.", cellm)],
    ]
    school = [
        [P("THE SCHOOL", eyebrow)],
        [field("School name", inner)],
        [field_row(["Province", "District", "Sector"], inner)],
        [field_row(["School code / TIN", "Telephone"], inner)],
        [field("Email", inner)],
        [field_row(["Represented by", "Title"], inner)],
        [P("Called <b>“the School”</b> or “you” in this agreement.", cellm)],
    ]

    def panel(rows):
        t = Table(rows, colWidths=[inner])
        t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                               ("TOPPADDING", (0, 0), (-1, -1), 1),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))
        return t

    t = Table([[panel(provider), "", panel(school)]], colWidths=[half, 4 * mm, half])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), TINT),
                           ("BOX", (2, 0), (2, 0), 0.8, LINE),
                           ("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("LEFTPADDING", (0, 0), (0, 0), pad),
                           ("LEFTPADDING", (2, 0), (2, 0), pad),
                           ("RIGHTPADDING", (0, 0), (-1, -1), pad),
                           ("LEFTPADDING", (1, 0), (1, 0), 0),
                           ("RIGHTPADDING", (1, 0), (1, 0), 0),
                           ("TOPPADDING", (0, 0), (-1, -1), pad),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), pad)]))
    return t


def modules():
    """What the school subscribes to: one row per module, each with its own tick."""
    rows = [
        ("Students", "Registration, student numbers, classes and enrolment history, "
                     "class lists, Excel import"),
        ("Staff", "Staff records and logins, teaching posts, staff attendance and leave"),
        ("Discipline", "Term conduct points, violations and each student's record"),
        ("Permissions", "Students leaving the school and their return"),
        ("Messaging", "SMS to parents and guardians, with delivery reports"),
        ("Studies", "Subjects, the levels they are taught at and their credits"),
        ("Reports", "Reports across the school's modules, downloadable as PDF and Excel"),
    ]
    widths = [12 * mm, 32 * mm, CW - 44 * mm]
    data = [["", P("MODULE", head_cell), P("WHAT IT COVERS", head_cell)]]
    data += [[Check(), P(f"<b>{name}</b>", cell), P(what, cell)] for name, what in rows]
    t = Table(data, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), NAVY),
                           ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, TINT]),
                           ("LINEBELOW", (0, -1), (-1, -1), 0.8, LINE),
                           ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                           ("ALIGN", (0, 1), (0, -1), "CENTER"),
                           ("TOPPADDING", (0, 0), (-1, -1), 4),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]))
    return t


def fees():
    """The commercial terms for this school, filled in when the agreement is made."""
    label_w = 62 * mm
    rows = [
        ("Subscription fee per term", "RWF, taxes included"),
        ("Fee per term in words", None),
        ("SMS included each term", "SMS"),
        ("Price of each extra SMS", "RWF"),
        ("Agreement starts on", None),
        ("Initial period", "year(s)"),
    ]
    data = []
    for text, unit in rows:
        if unit:
            value = Table([[Blank(), P(unit, cellm)]],
                          colWidths=[CW - label_w - 42 * mm, 34 * mm])
            value.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0),
                                       ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                                       ("LEFTPADDING", (1, 0), (1, 0), 6),
                                       ("VALIGN", (0, 0), (-1, -1), "BOTTOM")]))
        else:
            value = Blank()
        data.append([P(text, cellb), value])
    t = Table(data, colWidths=[label_w, CW - label_w])
    t.setStyle(TableStyle([("LINEBELOW", (0, 0), (-1, -2), 0.5, LINE),
                           ("BOX", (0, 0), (-1, -1), 0.8, LINE),
                           ("BACKGROUND", (0, 0), (0, -1), TINT),
                           ("VALIGN", (0, 0), (-1, -1), "BOTTOM"),
                           ("LEFTPADDING", (0, 0), (-1, -1), 6),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                           ("TOPPADDING", (0, 0), (-1, -1), 7),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
    return t


def terms(number, heading, items):
    """One section of Part B: a heading and its numbered points."""
    out = [P(f"{number}&nbsp;&nbsp;&nbsp;{heading}", section)]
    for i, text in enumerate(items, 1):
        out.append(P(f"<font color='{MUTED_HEX}'>{number}.{i}</font>&nbsp;&nbsp;{text}", term))
    return [KeepTogether(out[:2])] + out[2:]


def signatures():
    """One band per party: who they are on the left, name, role, date and signature on the right."""
    label_w = 52 * mm
    right_w = CW - label_w
    half = (right_w - 6 * mm) / 2

    def band(party, note, name=None, role=None, phone=None, signature=None,
             sign_height=20 * mm):
        def printed(label_text, value, width):
            if value is None:
                return field(label_text, width)
            t = Table([[P(label_text.upper(), tiny)], [P(value, cell)]],
                      colWidths=[width])
            t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0),
                                   ("TOPPADDING", (0, 0), (-1, -1), 0),
                                   ("BOTTOMPADDING", (0, 0), (-1, 0), 1),
                                   ("BOTTOMPADDING", (0, 1), (-1, 1), 5),
                                   ("LINEBELOW", (0, 1), (-1, 1), 0.6, RULE)]))
            return t

        sign_area = signature or Spacer(1, 18 * mm)
        sign = Table([[P("SIGNATURE AND STAMP", tiny)], [sign_area], [""]], colWidths=[half],
                     rowHeights=[None, sign_height, 2])
        sign.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0),
                                  ("TOPPADDING", (0, 0), (-1, -1), 0),
                                  ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
                                  ("VALIGN", (0, 1), (0, 1), "BOTTOM"),
                                  ("LINEBELOW", (0, 1), (-1, 1), 0.6, RULE)]))
        details = Table([[printed("Full name", name, half), "", sign],
                         [printed("Role", role, half), "", ""],
                         [printed("Telephone", phone, half), "", ""],
                         [field("Date", half), "", ""]],
                        colWidths=[half, 6 * mm, half])
        details.setStyle(TableStyle([("SPAN", (2, 0), (2, 3)),
                                     ("VALIGN", (0, 0), (-1, -1), "TOP"),
                                     ("LEFTPADDING", (0, 0), (-1, -1), 0),
                                     ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                                     ("TOPPADDING", (0, 0), (-1, -1), 2),
                                     ("BOTTOMPADDING", (0, 0), (-1, -1), 2)]))
        who = Table([[P("SIGNED FOR", eyebrow)], [P(f"<b>{party}</b>", ParagraphStyle(
                        "sp", parent=cell, fontSize=10.5, leading=14))], [P(note, cellm)]])
        who.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0),
                                 ("TOPPADDING", (0, 0), (-1, -1), 0),
                                 ("BOTTOMPADDING", (0, 0), (-1, -1), 2)]))
        t = Table([[who, details]], colWidths=[label_w, right_w])
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                               ("LINEABOVE", (0, 0), (-1, 0), 0.8, LINE),
                               ("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (0, 0), (0, 0), 6 * mm),
                               ("RIGHTPADDING", (1, 0), (1, 0), 0),
                               ("TOPPADDING", (0, 0), (-1, -1), 7),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
        return t

    return [
        band(COMPANY, f"The provider of {APP}.", SIGNATORY, SIGNATORY_TITLE, PHONE,
             Stamped(signature_image(half - 4 * mm, 18 * mm), half, 28 * mm, 26 * mm),
             sign_height=30 * mm),
        band("The School", "By the person named under “Represented by” in Part A."),
    ]


def story():
    s = [letterhead(), Spacer(1, 9), title_block(), Spacer(1, 8)]
    s.append(P(f"This agreement sets out how {COMPANY} provides {APP} to the school named "
               "below. Part A records this school's own subscription. Part B holds the "
               "terms that apply to it. Signing Part C accepts both.", lead))

    # Part A — this school's subscription
    s += part_heading("A", "YOUR SUBSCRIPTION")
    s.append(P("A1&nbsp;&nbsp;&nbsp;Who this agreement is between", section))
    s.append(parties())
    s.append(Spacer(1, 2))
    s.append(P("A2&nbsp;&nbsp;&nbsp;The school's first administrator", section))
    s.append(P(f"This person receives the School's first {APP} account and can give "
               "accounts to other staff.", ParagraphStyle("a2", parent=body,
                                                          textColor=MUTED, spaceAfter=3)))
    s.append(field_row(["Full name", "Email", "Telephone"], CW))
    s.append(KeepTogether([
        P("A3&nbsp;&nbsp;&nbsp;Modules — tick each one the School subscribes to", section),
        modules(),
    ]))
    s.append(Spacer(1, 3))
    s.append(P(f"Every subscription includes account set-up, training for the School's "
               f"first users, support, and the new features {COMPANY} releases to all "
               "schools, including student attendance, marks and report cards as they "
               "become available.", cellm))
    s.append(KeepTogether([
        P("A4&nbsp;&nbsp;&nbsp;Fees and duration", section),
        fees(),
    ]))

    # Part B — the terms
    s += part_heading("B", "TERMS", "These terms apply to every school using "
                      f"{APP}. Where they refer to a figure, it is the one written in "
                      "Part A.")
    s += terms("B1", "What we provide", [
        f"We give the School access to {APP} for the modules ticked in A3, from the start "
        "date in A4, through any up-to-date web browser.",
        "We set up the School's account, train its first users, answer questions, fix "
        "faults and keep the platform up to date. Changes made only for the School are "
        "quoted separately and agreed in writing first.",
        "We keep the School's information secure, backed up, and separate from every "
        "other school's information.",
    ])
    s += terms("B2", "What the School does", [
        "Enters accurate information and keeps it current, and gives us what we "
        "reasonably need to set up its account.",
        "Keeps passwords private, gives each person their own account, and closes the "
        "accounts of people who leave.",
        "Makes sure parents and guardians have agreed to receive SMS from the School "
        "before it sends them.",
    ])
    s += terms("B3", "Fees and invoices", [
        "We invoice the fee in A4 at the start of each academic term. The School pays "
        "within thirty (30) days of the invoice.",
        f"If an invoice is still unpaid thirty (30) days after it was issued, we may "
        f"suspend access to {APP} until it is paid. A suspension never deletes the "
        "School's information.",
        "Fees already paid are not refunded, except where this agreement says so.",
    ])
    s += terms("B4", "SMS", [
        "Each term includes the number of SMS in A4. SMS beyond it are charged at the "
        "price in A4 and added to the next invoice.",
        "One SMS is counted for each 160 characters of a message. A message the mobile "
        "network never accepted is not counted.",
    ])
    s += terms("B5", "The School's information", [
        "The School owns everything it and its users enter into the platform, including "
        "the personal data of students, parents and staff.",
        "We use that information only to provide the service, in line with Law No. "
        "058/2021 of 13/10/2021 relating to the protection of personal data and privacy. "
        "We never sell it or use it for advertising.",
    ])
    s += terms("B6", "Confidentiality", [
        "Each party keeps the other's non-public information, including the terms of "
        "this agreement, confidential, and uses it only for this agreement unless the "
        "law requires otherwise. This continues after the agreement ends.",
        "The School does not copy, resell or reverse engineer the platform.",
    ])
    s += terms("B7", "Disputes", [
        "The parties first try to settle any disagreement between themselves, then by "
        "mediation. If that fails, it goes to the competent courts of Rwanda, and this "
        "agreement is read under the laws of Rwanda.",
    ])
    s += terms("B8", "General", [
        "Notices are given in writing, by hand or by email, to the contacts in Part A.",
        "This agreement is the whole agreement between the parties about "
        f"{APP}. A change to it counts only if it is in writing and signed by both.",
    ])

    # Part C — signatures
    s += part_heading("C", "SIGNATURES", "Each party's representative signs below to "
                      "accept Parts A and B.")
    s += signatures()
    return s


def build(path):
    doc = BaseDocTemplate(path, pagesize=A4, leftMargin=LM, rightMargin=RM,
                          topMargin=TM, bottomMargin=BM,
                          title=f"{APP} - Service Agreement",
                          author=COMPANY, subject="Service Agreement",
                          creator=COMPANY)
    frame = Frame(LM, BM, CW, H - TM - BM, leftPadding=0, rightPadding=0,
                  topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate(frames=[frame], onPage=furniture)])
    _n[0] = 0
    doc.build(story())
    return doc.page


# Built twice: the first pass counts the pages for "Page x of y".
TOTAL[0] = build(OUT)
TOTAL[0] = build(OUT)
print("pages:", TOTAL[0])
