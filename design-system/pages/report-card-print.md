# Page override: Report cards and printed documents

Covers: report cards (`…/studies/classes/[classId]/report-cards`, built by
`lib/pdf/report-card.ts`), the Remarks page that feeds them
(`…/remarks`, `components/studies/marks/report-notes-grid.tsx`), the Results page,
the menu that opens them (`report-cards-menu.tsx`), and by extension every other
PDF: permission slip (`lib/pdf/permission-slip.ts`), discipline report, rosters,
violation list, and the `?format=pdf` table exports (`lib/pdf/table-document.ts`).

## The key fact

**These documents are generated on the server by PDFKit.** They are not web pages
and are not printed from the browser, so CSS, Tailwind, `@media print` and the
tokens in MASTER **cannot change how they look**. Their print quality is protected
by one rule:

> **This UI redesign does not edit `lib/pdf/*`, `lib/excel/*`, or the route
> handlers that serve them.** Any change to a printed document is a separate,
> explicitly approved task.

Their current print rules stay as they are (`lib/pdf/print-style.ts`): black and
dark-grey ink chosen for photocopying, minimum type size, school logo and Rwanda's
emblem opened once per document, portrait A4 report cards, A5 slips.

## What this redesign does touch (on-screen only)

### Report cards menu (`report-cards-menu.tsx`)
- One **Report cards ▾** button: "Term 1 — whole class", "Annual — whole class", and "One student…" (opens a student picker). On mobile, a bottom sheet with 44 px rows.
- PDFs open inline in a new tab (as now). While the server builds a class's cards (can take several seconds), the item shows "Preparing…" and the button is disabled, so it is not tapped repeatedly.
- Helper line: "Figures are worked out from the marks each time you download."

### Remarks page (`report-notes-grid.tsx`)
- Same grid rules as `marks-entry.md` (sticky student column, sticky save bar, saved state, unsaved highlighting).
- Text boxes grow with content (min 2 lines); character counter against `NOTE_MAX_LENGTH`; decision as a native select.
- Note on the page: "Where nothing is typed, the card prints a ruled line to write by hand."

### Results page
- Wide grid in its own scroll container, sticky name column, position and % right-aligned, tabular.
- `@media print` (browser print of the results table): MASTER §12; **landscape** (`@page { size: A4 landscape }` scoped to this page), repeat header row, hide controls.

### Download menus everywhere (`components/shared/download-menu.tsx`)
- One **Download ▾** button per page: "PDF" and "Excel", each with a file icon and a one-line description of what is included ("Honours your filters"). 44 px items on touch. Pending state while the file is generated.

## Phase 5 check (must pass before deploying)

For each: report card (term, annual, one student, whole class), permission slip, discipline report, class roster PDF, one `?format=pdf` export, and one Excel export:
- Download on the testing server before and after the redesign.
- Compare: starts with `%PDF`, same page count, same text (extract and diff), file opens; Excel opens with the same sheets and headers.
- `git diff main --stat -- lib/pdf lib/excel` is empty.
