# Page override: Discipline

Routes: `/schools/[id]/discipline` (classes with average points, term switcher),
`/discipline/classes/[classId]` (roster, lowest points first),
`/discipline/students/[studentId]` (points, history, PDF report),
`/discipline/violations` (configuration). Components: `components/discipline/*`.

**Who and where:** teachers on duty and the discipline master, standing in a
corridor with a phone, recording what just happened. Admins configure violations
and record for a whole class. The goal: **record a violation in as few taps as
possible, and never record the wrong student.**

## Points display

- Points are always shown as **"32 / 40"** with the term next to them ("Term 1 2026-2027"). The term switcher stays visible at the top of every discipline page.
- `points-badge.tsx` bands unchanged; the number is always visible (never only the colour).
- Class average on the dashboard: number + a thin bar (graphic colour) + the class name; sorted as now.

## Fast recording: target flow (from any place a student is visible)

1. **Find the student:** header search → student, or class roster → row. On the class roster each row/card has a **Record** button (44 px) on the right, so it is one tap from the list, without opening the profile.
2. **Choose the violation:** in the record dialog (bottom sheet on mobile), violations are a **searchable list grouped by category**, each row showing name and default points ("Late to class · −2"). The 5 most used in this school this term are shown first under "Frequent" *only if* that is derivable without a new query; otherwise alphabetical by category as now. One tap selects.
3. **Points to deduct** pre-fills with the violation's default (existing behaviour), as a number field with − / + steppers (44 px) and its maximum shown ("up to 5").
4. **Date** defaults to today (DD/MM/YYYY via `date-input`). **Notes** optional, collapsed under "Add a note".
5. **Text Parent 1** checkbox (opt-in, as now) shows the cost line "Sends 1 SMS · balance 340" and the Parent 1 warning when the phone is unusable.
6. **Record violation** (sticky primary). Success toast names the student and the new total ("Recorded for Uwase Aline. 38 / 40 this term.") and the roster row updates.

Taps from class roster: Record → violation → Record violation = **3 taps** when defaults fit.

- The dialog's title always shows the **student's name, class and photo**, so a wrong student is visible before saving.
- Whole-class recording (admins/monitors): the existing tick list with **Select all / none**, a sticky count ("28 of 32 selected"), and the SMS count to confirm before sending. Undo stays available.

## Overrides to MASTER

| MASTER rule | Here instead | Why |
| --- | --- | --- |
| Feature accent identity only (§3.4) | Same rule, restated because it is tempting here: the discipline accent is red, but **Record violation is `--primary`**. | A red main button reads as "danger / delete". |
| — | Deductions on screen are written "−2"; the PDF report keeps the ASCII "-2" (PDFKit's fonts have no "−"; see `context/gotchas.md`). | Not a design change, a constraint. |

## Violations page

Table → cards on mobile: name, category, default points, status (Active / Retired: the word users already know). Admin actions: Add violation (primary), Edit, Retire / Restore (confirm, with a visible label). Staff see it read-only (no disabled buttons, just no actions).

## Student discipline profile

Header: student identity + big **"32 / 40"** + term. Then records newest first (date DD/MM/YYYY · violation · −points · recorded by · edited marker). Download report (PDF, term picker) as an outline button.

## States

- No records this term: "No violations recorded this term. 40 / 40." (success tone).
- No violations configured: admin sees "Set up your school's violations first. **Add violation**"; staff see "No violations have been set up yet. Ask an administrator."
