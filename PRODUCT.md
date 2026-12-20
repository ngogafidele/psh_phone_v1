# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **School administrators** (head teacher, deputy, DOS, bursar and other admin logins): run their one school. They register and enrol students, manage staff, set up violations, the calendar and the school profile, write to parents and download rosters, reports and report cards.
- **Staff** (teachers, the DOS, matrons, patrons, gate staff): do the day-to-day work. They record violations, grant permission to leave and confirm returns, enter marks and write class-teacher remarks.
- **System Monitors** (Prime Systems Hub's own people): run the whole estate. They create schools, give out SMS credit, import students, switch features per school, manage accounts and links, choose the SMS provider and keep the company's finances.

Work happens on **computers and phones alike**, and both are first-class. Office work (rosters, marks, report cards, settings) is mostly on computers. Gate and classroom work (a permission at the gate, a violation in the corridor, calling a parent) is often on a phone, sometimes on slow mobile data.

## Product Purpose

Prime School Hub is the operational system of a Rwandan school: students, classes, staff, discipline, parent messaging, permissions to leave, and studies (subjects, marks, results, report cards). Attendance and Reports are planned but not yet built. Success means a school can answer "who did what, and when", can reach every parent by SMS and can print what it needs, without its data ever touching another school's.

## Positioning

- **Built for Rwanda.** The September–August school year in three terms. REB levels (Nursery, Primary, Senior) and TVET Levels 3–5. Rwandan mobile numbers. Kinyarwanda SMS to parents. Report cards shaped like the ones Rwandan schools already issue, with the national emblem.
- **Parents are reached by SMS.** Discipline and permission notices go to Parent 1, along with broadcasts. Each school has its own SMS wallet, every text passes through an outbox, delivery is tracked, and failed texts are refunded.
- **The discipline points system.** Every student starts each term on 40 points and deductions come from recorded violations. The history, the class rankings, the PDF reports and the parent notices all follow from that.
- **A managed service.** Prime Systems Hub runs it for the school (setup, imports, SMS credit, accounts, support) under a signed Service Agreement. It is not self-serve software.

## Operating Context

- Each school signs the Service Agreement (`documents/Prime-School-Hub-Service-Agreement.pdf`) and gets a System Monitor who sets it up. Accounts receive a one-time link to choose a password.
- Schools print a lot: rosters, discipline reports, A5 permission slips handed to the gate, report cards and exports. Prints are often photocopied.
- Every data page has an Excel download, with a PDF beside it.
- SMS can be refused by an operator or by the provider. "Sent" means accepted, not delivered, so delivery is checked afterwards.
- Two deployments exist: production (primeschoolhub.com) and testing.

## Capabilities and Constraints

- Screens are in **English**. SMS to parents are in **Kinyarwanda**. On screen the word is "parent" ("Parent 1"), not "guardian".
- **School isolation is absolute.** Another school's data is a 404, never a 403, and a URL or form value never grants access.
- History is ended or soft-deleted, not erased. Points, balances, statuses and results are worked out from records, never stored as running totals.
- Sensitive actions are deliberate: confirmations, typed confirmations for destructive changes, and an SMS count confirmed before sending to a whole class.
- A System Monitor never loses access to a feature. A switched-off feature is hidden from that school's users only.
- Not built yet: student Attendance, Reports, year-end promotion and locking a term's marks.

## Brand Commitments

- The product is **Prime School Hub**. The company is **Prime Systems Hub** ("School" is the product, "Systems" the company).
- Logos: `public/images/prime-school-hub-logo.svg` and `public/images/prime-systems-hub-logo.svg`. Each school's own logo comes from Cloudinary.
- Rwanda's national emblem (`public/images/Rwanda.png`) appears on report cards.
- Voice: plain, exact, polite English that says what happened and what to do next. No jargon, and no raw technical errors shown to the user.

## Evidence on Hand

- User guides: `documents/Prime-School-Hub-User-Guide.pdf` (full) and `-Schools.pdf` (without the System Monitor chapters), built by `documents/user-guide.py`, with screenshots in `documents/manual-screenshots/`.
- Sample documents: `documents/Sample-Report-Card.pdf`, `documents/Sample-SMS.pdf`, and the REB subjects and RTB trades references (`.docx`).
- Demo data: three seeded schools and seven demo accounts (`DEMO_ACCOUNTS.md`).
- **None on hand:** testimonials, customer quotes, school counts, usage figures and published pricing. Future work must not invent any of these.

## Product Principles

1. **The school's data is only the school's.** Isolation and auditability come before convenience.
2. **Every action has an owner.** Who recorded, granted, sent or changed something is kept and can be shown.
3. **Parents hear the truth.** A text says what was recorded, from whom, and is never sent without the sender choosing to send it.
4. **It has to work at the gate and on paper.** It must be quick on a phone on weak data, and legible when printed and photocopied.
5. **Run for the school, not by it.** Hard setup, imports and money belong to the System Monitor, so school users only see their own work.

## Accessibility & Inclusion

- Phones and slow connections are a normal case, not an edge case.
- Printed output must read in black-and-white photocopies: black body text, dark labels, nothing under 9pt (`lib/pdf/print-style.ts`).
- Keep the visible keyboard focus and contrast-checked tokens already in place (`scripts/check-contrast.mjs`).
