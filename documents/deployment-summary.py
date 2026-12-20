"""Prime School Hub - Deployment Summary (PDF).

Run:  python deployment-summary.py Prime-School-Hub-Deployment-Summary.pdf

Needs reportlab and svglib, as user-guide.py does. The logos are read from
public/images.

A short version of DEPLOYMENT.md at the project root, which stays the full
guide: every command, file and setting is explained there. When DEPLOYMENT.md
changes, change this too. It names settings but never holds their values.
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
    BaseDocTemplate, CondPageBreak, Frame, PageTemplate, Paragraph,
    Preformatted, Spacer, Table, TableStyle,
)
from svglib.svglib import svg2rlg

OUT = sys.argv[1] if len(sys.argv) > 1 else "deployment-summary.pdf"

HERE = Path(__file__).resolve().parent
IMAGES = HERE.parent / "public" / "images"
APP = "Prime School Hub"
COMPANY = "Prime Systems Hub"
EDITION = "November 2026"
REPO = "https://github.com/ngogafidele/schools_management_system"

# The same ink as the User Guide: black text, a grey that still prints solid.
NAVY = colors.HexColor("#1F3A5F")
TINT = colors.HexColor("#EEF2F7")
AMBER_TINT = colors.HexColor("#FDF6E3")
AMBER = colors.HexColor("#8A5A00")
INK = colors.HexColor("#000000")
MUTED = colors.HexColor("#374151")
LINE = colors.HexColor("#6B7280")
CODE_BG = colors.HexColor("#F3F4F6")

W, H = A4
LM = RM = 18 * mm
TM, BM = 16 * mm, 20 * mm
CW = W - LM - RM

SANS, SANS_B, MONO = "Helvetica", "Helvetica-Bold", "Courier"

body = ParagraphStyle("body", fontName=SANS, fontSize=9.5, leading=13, textColor=INK,
                      alignment=TA_LEFT, spaceAfter=5)
lead = ParagraphStyle("lead", parent=body, fontSize=10.5, leading=14.5, textColor=MUTED,
                      spaceAfter=8)
title_style = ParagraphStyle("title", fontName=SANS_B, fontSize=26, leading=30,
                             textColor=NAVY, spaceAfter=4)
eyebrow = ParagraphStyle("eyebrow", fontName=SANS_B, fontSize=9.5, leading=12,
                         textColor=MUTED, spaceAfter=2)
section_style = ParagraphStyle("section", fontName=SANS_B, fontSize=13, leading=16,
                               textColor=NAVY, spaceBefore=10, spaceAfter=5)
item = ParagraphStyle("item", parent=body, spaceAfter=2.5)
cell = ParagraphStyle("cell", fontName=SANS, fontSize=9, leading=11.5, textColor=INK)
head_cell = ParagraphStyle("headcell", parent=cell, fontName=SANS_B, textColor=colors.white)
code_style = ParagraphStyle("code", fontName=MONO, fontSize=8.6, leading=11, textColor=INK)


# ---------------------------------------------------------------------------
# Building blocks
# ---------------------------------------------------------------------------

def P(text, style=body):
    return Paragraph(text, style)


def c(text):
    """A command, file or setting name inside a sentence."""
    return f'<font name="{MONO}">{text}</font>'


def sec(number, title):
    return [CondPageBreak(40 * mm), P(f"{number}.&nbsp;&nbsp;{title}", section_style)]


def bullets(items):
    out = [P(f"&bull;&nbsp; {t}", ParagraphStyle("b", parent=item, leftIndent=10,
                                                firstLineIndent=-10)) for t in items]
    return out + [Spacer(1, 3)]


def steps(items):
    """Numbered steps, each a line or a (line, command block) pair."""
    rows = []
    for i, entry in enumerate(items, 1):
        text, cmds = (entry if isinstance(entry, tuple) else (entry, None))
        content = [P(text, item)]
        if cmds:
            content += code(cmds, width=CW - 8 * mm)
        rows.append([P(f"<b>{i}</b>", ParagraphStyle("n", parent=item, textColor=NAVY)),
                     content])
    t = Table(rows, colWidths=[8 * mm, CW - 8 * mm], hAlign="LEFT")
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("LEFTPADDING", (0, 0), (-1, -1), 0),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                           ("TOPPADDING", (0, 0), (-1, -1), 0),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]))
    return [t, Spacer(1, 4)]


def code(text, width=CW):
    """Commands as typed, on a grey panel."""
    box = Table([[Preformatted(text.strip("\n"), code_style)]], colWidths=[width])
    box.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), CODE_BG),
                             ("BOX", (0, 0), (-1, -1), 0.4, LINE),
                             ("LEFTPADDING", (0, 0), (-1, -1), 6),
                             ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                             ("TOPPADDING", (0, 0), (-1, -1), 5),
                             ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
    return [Spacer(1, 1), box, Spacer(1, 5)]


def note(text, label="Note", warn=False):
    tint, edge = (AMBER_TINT, AMBER) if warn else (TINT, NAVY)
    box = Table([[P(f"<b>{label}.</b> {text}", ParagraphStyle(
        "note", parent=body, fontSize=9.2, leading=12.8, spaceAfter=0))]],
        colWidths=[CW])
    box.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), tint),
                             ("LINEBEFORE", (0, 0), (0, -1), 2.5, edge),
                             ("LEFTPADDING", (0, 0), (-1, -1), 8),
                             ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                             ("TOPPADDING", (0, 0), (-1, -1), 6),
                             ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
    return [Spacer(1, 2), box, Spacer(1, 7)]


def table(headers, rows, widths):
    data = [[P(h, head_cell) for h in headers]] + \
           [[P(x, cell) for x in r] for r in rows]
    t = Table(data, colWidths=[w * CW for w in widths], repeatRows=1, hAlign="LEFT")
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), NAVY),
                           ("VALIGN", (0, 0), (-1, -1), "TOP"),
                           ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, TINT]),
                           ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
                           ("LEFTPADDING", (0, 0), (-1, -1), 5),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                           ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5)]))
    return [t, Spacer(1, 7)]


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


# ---------------------------------------------------------------------------
# Content (from DEPLOYMENT.md)
# ---------------------------------------------------------------------------

def heading():
    size = 16 * mm
    marks = Table([[logo("prime-school-hub-logo.svg", size), "",
                    logo("prime-systems-hub-logo.svg", size)]],
                  colWidths=[size, CW - 2 * size, size])
    marks.setStyle(TableStyle([("ALIGN", (-1, 0), (-1, 0), "RIGHT"),
                               ("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))
    return [
        marks,
        Spacer(1, 8 * mm),
        P(APP.upper(), eyebrow),
        P("Deployment Summary", title_style),
        P("Where the app runs, how to put it live, and how to deploy an update. "
          f"The full guide, with every command explained, is {c('DEPLOYMENT.md')} "
          "in the project's repository.", lead),
    ]


def where_it_runs():
    s = sec(1, "Where it runs")
    s += table(["What", "Where"], [
        ["The source code", f'GitHub, private, branch <b>main</b>:<br/>'
                            f'<link href="{REPO}" color="#1F3A5F">'
                            f'{c(REPO.removeprefix("https://"))}</link><br/>'
                            "The server reads it with a deploy key."],
        ["The app", "A Contabo VPS (Cloud VPS 10, Ubuntu 24.04, United States East), "
                    "behind Nginx with HTTPS"],
        ["The database", "Neon (PostgreSQL), AWS US East 2 (Ohio): its own production "
                         "database, pooled connection"],
        ["Profile photos and school logos", "Cloudinary, in a production environment of "
                                            "its own"],
        ["SMS to parents, and account links to phone-only staff",
         "SwiftQom; Pindo is the backup, switched by hand by a System Monitor"],
        ["Emails with account links", f"Resend, from {c('info@primeschoolhub.com')}"],
    ], [0.38, 0.62])
    s += table(["Domain", "Server"], [
        [c("primeschoolhub.com"), "Real production"],
        [c("primeschool.duckdns.org"), "Testing and internal use"],
    ], [0.38, 0.62])
    s += [P("The VPS keeps no data of its own, so it can be rebuilt at any time from "
            "the GitHub repository and the steps below. Opening the repository needs "
            "a GitHub account that has been given access to it.")]
    s += note(f"Both servers share one SwiftQom account. On the <b>testing server "
              f"only</b>, put {c('SMS_DELIVERY_SWEEP=&quot;off&quot;')} in "
              f"{c('.env')} and restart the app, or the two servers share SwiftQom's "
              "hourly request limit.")
    return s


def before_you_start():
    s = sec(2, "Before you start")
    s += bullets([
        "Accounts on GitHub, Neon, Cloudinary, SwiftQom, Resend, Cloudflare and Contabo "
        "(Pindo optional).",
        "Everything committed and pushed to the <b>main</b> branch, including every "
        f"folder in {c('prisma/migrations')}. {c('.env')} is never committed.",
        "The email the first System Monitor will sign in with.",
        "A new, <b>empty</b> Neon database for production. Never a copy of the "
        "development one: it holds demo schools and demo accounts whose password is "
        "public.",
    ])
    return s


def settings():
    s = sec(3, "The server's settings (.env)")
    s += [P(f"Kept in {c('~/app/.env')} on the server, readable only by its owner "
            f"({c('chmod 600 .env')}). Restart the app after changing one.")]
    s += table(["Setting", "What it is", "Where it comes from"], [
        [c("DATABASE_URL"), "The production database", "Neon, Connect, pooled "
                                                       "(host contains -pooler)"],
        [c("NEXTAUTH_URL"), "The site's address, also inside every account link",
         f"Exactly {c('https://primeschoolhub.com')}"],
        [c("NEXTAUTH_SECRET"), "Signs sign-in sessions",
         f"New on the server: {c('openssl rand -base64 32')}"],
        [c("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME"), "Cloudinary cloud name",
         "Cloudinary, API Keys. Built into the app: rebuild after changing"],
        [c("CLOUDINARY_API_KEY"), "Cloudinary key", "Cloudinary, API Keys"],
        [c("CLOUDINARY_API_SECRET"), "Cloudinary secret", "Cloudinary, API Keys"],
        [c("SWIFTQOM_API_KEY"), "SMS key. Without it nothing reaches a parent, "
                                "yet SMS are still taken from the balance", "SwiftQom"],
        [c("SWIFTQOM_SENDER_ID"), "The name SMS go out under", "SwiftQom"],
        [c("PINDO_API_TOKEN"), "Backup SMS (optional; needs the sender ID too)",
         "Pindo, Security"],
        [c("PINDO_SENDER_ID"), "Backup SMS sender name", "Pindo, SMS Configurations"],
        [c("PINDO_WEBHOOK_SECRET"), "Guards Pindo's delivery reports (32+ characters)",
         f"New on the server: {c('openssl rand -hex 32')}"],
        [c("SETUP_LINK_KEY"), "Lets System Monitors view unused account links",
         f"New on the server: {c('openssl rand -base64 32')}"],
        [c("RESEND_API_KEY"), "Sends account-link emails",
         "Resend, a sending-only key for primeschoolhub.com"],
        [c("EMAIL_FROM"), "The sender of those emails",
         c("Prime School Hub &lt;info@primeschoolhub.com&gt;")],
        [c("SMS_DELIVERY_SWEEP"), "Testing server only", c('"off"')],
    ], [0.39, 0.30, 0.31])
    s += note("Make every secret new on the server; never copy one from a PC. "
              "Keep the values out of chats, emails and documents.", warn=True)
    return s


def first_deployment():
    s = sec(4, "First deployment, in order")
    s += steps([
        "<b>Domain.</b> In Cloudflare, point primeschoolhub.com at the VPS: an A record "
        "and an AAAA record for @, and a CNAME for www. All three <b>DNS only</b> (grey "
        f"cloud), not Proxied. Check with {c('nslookup primeschoolhub.com')}.",
        ("<b>Server.</b> As root: updates, Kigali time, a firewall allowing only SSH, "
         "HTTP and HTTPS, then Node.js 24, Git, Nginx and Certbot. The app runs as the "
         "user ngoga.",
         "apt update && apt -y full-upgrade\n"
         "timedatectl set-timezone Africa/Kigali\n"
         "ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable\n"
         "curl -fsSL https://deb.nodesource.com/setup_24.x | bash -\n"
         "apt -y install nodejs git nginx build-essential certbot python3-certbot-nginx"),
        ("<b>Code.</b> Add the server's deploy key to GitHub (read only), clone into "
         f"{c('~/app')}, and write {c('.env')} (section 3).",
         "git clone git@github.com:ngogafidele/schools_management_system.git ~/app\n"
         "cd ~/app && git checkout main && nano .env && chmod 600 .env"),
        ("<b>Install, create the tables, build.</b> The last line checks the SMS key "
         "and sender ID; it sends nothing.",
         "npm ci\n"
         "npx prisma migrate deploy\n"
         "npx prisma migrate status     # \"Database schema is up to date!\"\n"
         "npm run build\n"
         "node scripts/check-swiftqom.mts"),
        ("<b>First System Monitor.</b> Prints a temporary password once: copy it. "
         "Later monitors are added from the app.",
         'node scripts/create-monitor.mts YOUR_EMAIL "Your Full Name"'),
        f"<b>Service.</b> A systemd service, {c('school')}, runs {c('next start')} on "
        f"127.0.0.1:3000 as ngoga with {c('TZ=Africa/Kigali')}, starts at boot and "
        f"restarts on a crash: {c('sudo systemctl enable --now school')}.",
        f"<b>Nginx and HTTPS.</b> A site for primeschoolhub.com and www passing to "
        f"port 3000, with {c('client_max_body_size 10m')} for imports and photos. Then "
        f"{c('sudo certbot --nginx -d primeschoolhub.com -d www.primeschoolhub.com --redirect')}, "
        "and send www on to the bare address in the HTTPS block.",
        "<b>Old address.</b> Only once NEXTAUTH_URL points at primeschoolhub.com and the "
        "app has restarted: make primeschool.duckdns.org's HTTPS block a 301 redirect "
        "to https://primeschoolhub.com (earlier breaks sign-in).",
    ])
    return s


def checks():
    s = sec(5, "After a first deployment: checks")
    s += bullets([
        "Sign in at https://primeschoolhub.com/login with the monitor's email and the "
        "temporary password, and choose a new one. The www and DuckDNS addresses should "
        "land on primeschoolhub.com.",
        "<b>Create School</b>: the dialog should say \"Emailed to ...\", and the email "
        "should come from info@primeschoolhub.com with a link to "
        "https://primeschoolhub.com/set-password/... (look in Spam the first times).",
        "Set the school's logo: it should show in the header and in Cloudinary under "
        "school_management.",
        "<b>Allocate SMS</b> (a new school has none), then <b>Send again</b> on a "
        "phone-only administrator's row under System links.",
        "Import the students with <b>Import Excel</b> (System Monitors only).",
    ])
    return s


def updates():
    s = sec(6, "Deploying an update")
    s += [P("After pushing to GitHub's main branch, on the server, outside school "
            "hours (the site may be slow or down for a minute while it builds):")]
    s += code("cd ~/app\n"
              "git pull\n"
              "npm ci\n"
              "npx prisma migrate deploy\n"
              "npm run build\n"
              "sudo systemctl restart school")
    s += note(f"<b>A database change can delete data.</b> When an update brings a new "
              f"folder in {c('prisma/migrations')}, read its {c('migration.sql')} "
              "first and make a restore point: Neon console, Branches, a branch of "
              "production named for the date. Delete the branch once the update works. "
              "If a migration stops, restore from the branch and ask before retrying.",
              label="Before migrating", warn=True)
    return s


def rules_and_running():
    s = sec(7, "Never")
    s += bullets([
        f"Run {c('npx prisma db seed')} against production: it creates demo schools and "
        "demo accounts with a public password.",
        f"Point a PC's {c('.env')} at the production database: test scripts write to "
        "whichever database it names.",
        "Set the Cloudflare records to Proxied: the server's own Certbot certificate "
        "must be the one in use.",
        "Switch on Resend click or open tracking: it rewrites the link in every email.",
    ])
    s += sec(8, "Day to day")
    s += table(["When", "Do this"], [
        ["See what the app logged", c("journalctl -u school -n 100")],
        ["Restart the app", c("sudo systemctl restart school")],
        ["A setting in .env changed", "Restart. For NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, "
                                      f"{c('npm run build')} first."],
        ["A page fails once, works on reload",
         "Usually Neon dropping a connection (\"Connection terminated unexpectedly\"), "
         "not a bug."],
        ["Someone's account link never came",
         "\"Texted\" means SwiftQom accepted it; the phone network can still refuse it. "
         "Copy the link from System links and pass it on."],
        ["SwiftQom is failing", "A System Monitor switches to Pindo under SMS Provider on "
                                "/system. Nothing switches by itself."],
        ["Signing in", "Accounts made before October 2026 use their email; newer ones "
                       "use the username chosen on their link."],
    ], [0.34, 0.66])
    return s


def story():
    s = heading()
    for part in (where_it_runs, before_you_start, settings, first_deployment, checks,
                 updates, rules_and_running):
        s += part()
    return s


# ---------------------------------------------------------------------------
# Page furniture and build
# ---------------------------------------------------------------------------

TOTAL = [0]


def furniture(canv, doc):
    canv.saveState()
    canv.setStrokeColor(LINE)
    canv.setLineWidth(0.6)
    canv.line(LM, 14 * mm, W - RM, 14 * mm)
    canv.setFont(SANS, 9)
    canv.setFillColor(MUTED)
    canv.drawString(LM, 10 * mm, f"{APP} Deployment Summary  ·  {COMPANY}  ·  "
                                 f"{EDITION}  ·  Internal")
    canv.drawRightString(W - RM, 10 * mm, f"Page {doc.page} of {TOTAL[0] or '?'}")
    canv.restoreState()


def build(path):
    doc = BaseDocTemplate(path, pagesize=A4, leftMargin=LM, rightMargin=RM,
                          topMargin=TM, bottomMargin=BM,
                          title=f"{APP} - Deployment Summary", author=COMPANY,
                          subject="Deployment Summary", creator=COMPANY)
    frame = Frame(LM, BM, CW, H - TM - BM, leftPadding=0, rightPadding=0,
                  topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate("main", frames=[frame], onPage=furniture)])
    doc.build(story())
    return doc.page


# Built twice: the first pass counts the pages for "Page x of y".
TOTAL[0] = build(OUT)
TOTAL[0] = build(OUT)
print("pages:", TOTAL[0])
