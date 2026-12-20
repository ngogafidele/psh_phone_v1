# Memory — Marks analysis charts, TVET term decisions, report card screenshot (+ earlier: TVET report changes, School Manager)

Last updated: 2026-12-16, Kigali

Two sessions on 2026-12-16. The later one comes first; the earlier one is kept below it.

Details are in `context/progress-tracker.md` (top entries: "TVET term reports: year-so-far decisions", "Marks analysis charts", "TVET report and report card changes"), `context/architecture.md` (Marks analysis; TVET: The learner's assessment report; Report cards) and `context/ui-registry.md` (Marks analysis; Learner's assessment report PDF; Remarks).

## What was built (later session)

1. **Marks analysis charts** (no migration):
   - Pure figures: `lib/marks-analysis.ts` (`sheetAnalysis`, `classAnalysis`, `sheetPassLine`, `GENERAL_PASS_LINE` = 50, bands, `figure`), tested in `tests/unit/marks-analysis.test.mts` (15 tests).
   - Results builders: `lib/queries/results-analysis.ts` (`termResultsAnalysis`, `yearResultsAnalysis`).
   - Screen: `components/studies/marks/marks-analysis-panel.tsx` (server: tiles, note, charts) and `marks-bar-chart.tsx` (client, Recharts; "columns" or "rows" layout; key, tooltip, sr-only table).
   - PDF: `lib/pdf/marks-analysis.ts`, hooked in through `TableDocument.analysis` (`lib/pdf/table-document.ts`) and `tableDownload({ analysis })` (`lib/downloads.ts`). Excel is unchanged.
   - Mark sheet page and its export route: tiles (average, highest, lowest, median, 50% or more / at or above the pass line, marks missing), spread of totals, average per test.
   - Results page (term view, and the TVET year view) and its export route: highest, lowest, median, 50% or more; average per subject (rows); spread of term or year %; class average by term. For managers the page reads every term with `loadTerms` and takes the current term's results from that reading.
   - `types/pdfkit.d.ts` gained `roundedRect`, `dash`, `undash`.
2. **TVET term reports use year-so-far decisions:** `suggestedManagerComment` (`lib/tvet-report.ts`) counts NYC from `module.annual?.decision` on term reports too. The PDF's C/NYC column already did this. Test rewritten in `tests/unit/tvet-report.test.mts`. The wording in `documents/user-guide.py` and `report-cards-explained.py` was corrected, and both user guides and the TVET explainer PDF rebuilt.
3. **Screenshot:** `documents/manual-screenshots/studies-report-card.png` retaken without the "Printed" footer (Iradukunda Sandrine, Senior 1 A, Term 1, Rwamagana; 1199×1696). Both user guides (50 and 43 pages) and the GE "How Report Cards Are Made" PDF (11 pages) rebuilt.

## Decisions made (later session)

- **Who sees the charts:** mark sheet, those who can mark the subject (`canEdit`); Results, those who manage Studies (`canManageStudies`). The same rules as the downloads.
- **Charts also go in the PDF downloads, not in Excel.** Gender and cross-class comparisons were offered and declined.
- **General Education pass line is 50%** (`GENERAL_PASS_LINE`), confirmed by the user. Overall term and year %s are always measured against 50%; TVET modules use their kind's line.
- Only complete results count, and a note says how many are left out. A test's own average takes everyone marked in that test.
- TVET term charts say "at or above the pass line", never C/NYC.
- TVET term reports judge NYC by the year-so-far decision; the % stays the term's.

## Decisions made (earlier session, still in force)

- **The comment rules:**
  - any NYC module: "Needs to improve in N module(s)."
  - otherwise by %: 80 and above "Excellent performance. Keep it up.", 70 and above "Very good work.", below that "Good work. Aim higher."
  - Annual reports use the year's % and the modules' decisions, re-assessments included. Term reports use the term's % and the year-so-far decisions.
  - Worked out at each download, never stored. A typed comment always wins.
- **School Manager's name:** the earliest-hired `HEAD_TEACHER`, ACTIVE or ON_LEAVE, not deleted; null leaves the line blank. Only the label changes at TVET schools.
- **Deliberation warning:** it only warns and never blocks the save.

## Problems solved

- **CRLF files:** a CRLF-aware edit helper lives in the scratchpad (`sub.py`, `apply(path, [(old, new)])`, asserting each old text is unique). Recreate it if the scratchpad is cleared.
- **Rendering PDFs:** PyMuPDF is installed in the scratchpad only (`scratchpad/pylib`, `import pymupdf` with that path on `sys.path`).
- **Running PDF code outside Next:** use jiti from `node_modules/jiti/lib/jiti.mjs` with alias `{"@/": root + "/"}`.
- **Running `next start` for checks:** spawn it through node with `SWIFTQOM_*`, `PINDO_*` and `RESEND_API_KEY` empty, the provider URLs pointed at a closed port, and `SMS_DELIVERY_SWEEP=off`. After TaskStop, check the port: the `next start` child can stay alive (end it with `taskkill /T /F`).
- **Recharts 3 types:** a mixed domain `[0, "auto"]` doesn't type-check; leave `domain` undefined for a count axis.
- **PDFKit:** a right-aligned line with `lineBreak: false` still wraps. Long row labels are cut by hand (`fitLine`).
- The safety check refuses `rm -f $VAR`. Use new file names instead of deleting.

## Current state

- Lint, `tsc`, `npm test` (832/832) and `npm run build` pass. Graphify is updated.
- Checked live on the testing database:
  - GE and TVET mark sheets, Results (term and year) and their four PDFs
  - an admin sees the Results analysis; staff see neither it nor the download (PDF 404)
- **Not done:** viewing the drawn charts in a real browser (there is no browser tool here), and a visual check of TVET term and annual report PDFs from the app.
- **Known issue:** with a custom pass line, the one-decimal display can show the line beside NYC (e.g. 70.95 shown as 71.0 under a 71% line).

## Next session starts with

- Ask the user whether the charts look right in their browser (a mark sheet and a Results page, signed in as a manager).
- Download a TVET term report and an annual report from the app and check them visually: NYC counts and the suggested comment should follow the year so far.
- Check whether the user wants the 2-hour `pg` timestamp trap (memory: guide-screenshots) added to `context/gotchas.md`.

## Open questions

- None outstanding from the user.
- Reminder: the user commits everything. Never run git; list the changed files for them.
