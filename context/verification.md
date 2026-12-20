# Verification

How work in this project is actually checked, what each layer covers, and —
importantly — what cannot be checked from a shell at all.

## The layers

| Layer | Command | Covers |
| --- | --- | --- |
| Unit | `npm test` | Pure modules under `tests/unit` — arithmetic, schemas, status rules, time conversion; no DB |
| Lint | `npm run lint` | ESLint, including `react-hooks` rules that fail on `setState` in effects |
| Types | `npx tsc --noEmit` | Whole project, including `.next/types` route typing |
| Data layer | `node prisma/verify-*.mts` | Constraints, predicates and transaction semantics against the real database |
| HTTP | `bash scripts/check-*.sh` | Pages, status codes, authorization, rendered markup |
| Browser | — | Anything inside a dialog, and any visual judgement |

`npm run build` works, but on Windows only from the correctly cased path
(`D:\Ngoga\...`) — from `d:\ngoga\...` it fails at prerender. See
`context/gotchas.md`.

## Data-layer scripts

```bash
node prisma/verify-students.mts        # cross-school scoping, class rules, enrolment history
node prisma/verify-discipline.mts      # points arithmetic, term isolation, audit fields
node prisma/verify-constraints.mts     # composite-FK school isolation, seed shape
node prisma/verify-create-school.mts   # validation, derived type, calendar, rollback
node prisma/verify-staff.mts           # assignments, attendance uniqueness, leave decisions
node prisma/verify-staff-edit.mts      # Edit details (saveStaffDetails): the login following name/email/phone and its refusals, leaving/suspension/non-teaching position and what each ends, back in post, self-suspension, last administrator, another school's staff
node prisma/verify-discipline-manager.mts # Discipline managers (setDisciplineManager): the rule (managesDiscipline, managesViolations following it, a matron not one by position), on/off with who and when, another school refused, the who-and-when CHECK; borrows a teacher and puts them back
node prisma/verify-studies-manager.mts # Studies managers (setStudiesManager): on/off with who and when, managesStudies following it, DOS and another school refused, the who-and-when CHECK; borrows a teacher and puts them back
node prisma/verify-password-gate.mts   # the mustChangePassword gate
node prisma/verify-account-links.mts   # account links: hash and encrypted copy, open-never-uses, once only, replace, expiry, deactivated, resets, races, CHECKs
node prisma/verify-db-client.mts       # the Prisma singleton
node prisma/verify-messaging.mts       # SMS wording (GSM-7), segments, recipient planning, SwiftQom request/replies — no DB, fetch stubbed
node prisma/verify-wallet.mts          # SMS wallet: derived balance, refunds, request CHECKs, one-pending index, two sends racing for the last SMS
node prisma/verify-excel-import.mts    # upload gate, template, header/cell/date parsing, export helpers, and the real bulk write incl. collision retry
node prisma/verify-permissions.mts     # StudentPermission composite FK and CHECKs, grantedBy RESTRICT, status filters vs badges on real rows, the conditional mark-returned write
node prisma/verify-photos.mts          # LIVE Cloudinary: upload lands in school_management/<slug>/students, 1024px cap, served, deleted; plus the photo compare-and-swap in the DB
node prisma/verify-studies.mts         # one level per subject: level CHECK, name/code unique within a level (index names), scoped edits, per-level counts
node prisma/verify-marks.mts           # marks: composite FKs, one sheet per class/subject/term, one exam (index names), ranges, the save upsert's audit fields, cascades
node prisma/verify-finance.mts         # system finances: amount/name/end-date/removal CHECKs, SET NULL from School, the summary leaving removed rows out
node prisma/verify-budget.mts          # budgets: category default, line CHECKs (period, amount, details, school only on revenue), history written with the line, Restrict, SET NULL, the comparison, two copies at once
node prisma/verify-invoices.mts        # invoices: five numbered at once (advisory lock), no number twice, removed included; date/number/term-copy/paid/removed/notes/line CHECKs; another school's term refused; snapshot total; SET NULL from a term; CASCADE from a school
node prisma/verify-monitors.mts        # monitors managing monitors: simultaneous deactivations leave one active, promotion ends memberships
node prisma/verify-report-notes.mts    # report card notes: composite FKs, one per student/class(/term), the 160-character and non-blank CHECKs, the save statements, cascades
node prisma/verify-reclassify.mts      # changing a classification: confirmation, what is deleted with the classes and what is kept
node prisma/verify-class-delete.mts    # deleting a class: asked first (always), name and same counts, a late enrolment asked again, a finished year refused, a later year allowed, another school's not found; enrolments, marks, notes, posts, lessons and whole-class entries go; students, their discipline records and points, subjects, staff and other classes stay
node prisma/verify-trades.mts          # TVET trades and modules: composite keys, CHECKs, uniqueness per level and trade, which modules a level takes, a shared module's teacher by trade, switching off, leaving TVET
node prisma/verify-module-delete.mts   # deleting a TVET module (lib/module-delete.ts): refused with any mark or re-assessment, also one entered after asking; asked first (always), name and same counts, stale counts asked again, another school's not found; its empty sheets and tests, teachers, posts and lessons go; the level, learners, trade and other modules (with their marks and lessons) stay
node prisma/verify-trade-delete.mts    # deleting a trade: asked first (always), name and same counts, a stale count asked again, another school's not found; its modules, sheets, marks, re-assessments, posts, teachers and lessons go; its levels (without it), learners, shared modules and other trades stay
node prisma/verify-tvet-marks.mts      # TVET marks: a sheet's scheme decides its tests' kinds and cannot change once it has one; re-assessments 0-100, one per learner/module/level, audited; pass lines 1-100 per year, RTB's 50/50/70 default and inherited from the year before; a year note holds a decision or a deliberation, never both
node prisma/verify-red-line.mts        # the red line: no row means none, the upsert's audit fields, one row per school, the 1-39 CHECK, RESTRICT, cascade, who is below from real records
node prisma/verify-discipline-decisions.mts  # decisions: the real takeDecision/deleteDecision, refusals, snapshots, Expelled and giving the status back, two expulsions racing, CHECKs, composite FK, RESTRICT
node prisma/verify-features.mts        # per-school feature switches: default on, only changes written, audit fields, unique/CHECK/RESTRICT/cascade
node prisma/verify-deletions.mts       # soft deletion: points given back, enrolment and posts ended, membership ended and restored, number not reused, CHECKs
node prisma/verify-broadcast.mts       # the real broadcast engine (batched raw UPDATE, stop-on-account-refusal, retries) and SmsMessage CHECKs — provider stubbed
node prisma/verify-delivery-sweep.mts  # the automatic delivery check: which messages wait, a minute's delay, 2 a tick oldest first, once only, idle — check stubbed
node prisma/verify-check-all.mts       # Check all: the school's Accepted messages checked or not, oldest first, one run at a time, 100 a press — check stubbed
node prisma/verify-settings.mts        # settings: next academic year (once, races), current term and year together, no going back, one current year/term (index names), term dates (gaps, order, year, records covered, finished years, a race), contact CHECKs, RESTRICT
node prisma/verify-timetable.mts      # bell schedules: the save (replace whole, stale-version refusal), one per school/year/section incl. TVET (NULLS NOT DISTINCT), one usual day, one break per period, composite FKs, every CHECK, RESTRICT, cascades; class timetables: one lesson per period, the teacher-clash exclusion constraint (overlap only, per year, no-teacher lessons left out), class/subject/teacher keys, CHECKs, the one-statement retime (a swap included), Subject.periodsPerWeek, cascades
                                      # (Timetable stage 3 added no tables; tests/unit/timetable-downloads.test.mts covers its grid, leave arithmetic and download tables)
node prisma/verify-support.mts         # support chat: one chat per user and school, a retried message saved once, seen/done only forward, the sending limit, images (kept, taken back, who finds them; storage stubbed), emails (when, to whom, once, retries; provider stubbed), the 7 days and the cleanup, CHECKs and keys
node prisma/verify-support-images.mts  # support images on the real Cloudinary account: one small PNG uploaded, refused unsigned, deleted; no database
node prisma/verify-sms-provider.mts    # the SMS provider switch: the setting row, falling back when unconfigured, Pindo webhook reports moving only SENT rows
```

`verify-messaging` proves the request matches the contract probed from
SwiftQom's live API, not that the API has not changed since. That needs a
real key:

```bash
node scripts/check-swiftqom.mts                    # key and sender IDs (free)
node scripts/check-swiftqom.mts --send 0788123456  # one real, billed test SMS
```

Each cleans up after itself, on entry as well as exit, using a distinctive
marker (`ZZ-VERIFY-*`, `ZZ-SMS-VERIFY`). Follow that pattern in new ones, and
**wrap cleanup in a retry** — the pooled endpoint times out, and a failed
cleanup leaves fixtures behind. Find fixtures by something the checks never
change: `verify-staff-edit.mts` first found its logins by email, a check
removed one login's email, and that login was left behind (2026-12-11).

These scripts assume the seeded demo data. They also assume less than they
used to: `verify-constraints.mts` once picked an arbitrary Kigali student and
broke when registration stopped implying enrolment, so it now explicitly asks
for a student who holds one. Prefer a query that states its requirement over
`findFirst`.

## HTTP suites

Both need a running server and a seeded database:

```bash
BASE=http://127.0.0.1:3000 bash scripts/check-authz.sh              # 394 checks as of 2026-12-16 (389 pass; 5 known failures: Add Subject on a Kigali level x2, Record for class x2, staff get a 404)
BASE=http://127.0.0.1:3000 bash scripts/check-definition-of-done.sh # 75 checks as of 2026-10-14, plus MANUAL items
```

`check-authz.sh` is the important one. It exercises the invariant the whole
schema is built around: a school administrator cannot reach another school's
data by changing an id in the URL, deep routes included, and unauthorized
access is a 404 rather than a 403. It also covers the temporary-password gate,
the public account-link page (`scripts/account-link.mjs` makes a throwaway
link), and the rule that school users have no cross-school page at all.

`check-definition-of-done.sh` walks the product's ten acceptance items. Items
whose effects are mutations are marked `MANUAL` with the click path, because
they cannot be driven from `curl` (see below).

Both read seeded ids via `scripts/print-*.mjs`, so they survive a re-seed.

## What cannot be verified from a shell

**Server Actions.** React encodes action arguments in a wire format that needs
a browser to produce. `curl` can reach the page that renders the trigger, but
not invoke the action. Cover the action's *logic* at the data layer instead —
replicate its predicate or its write in a `verify-*.mts` script and assert
against the real constraints.

**Dialog interiors.** Base UI mounts dialog content on open, so form fields,
confirmation copy and previews are simply not in the response. Assert on the
trigger, not the contents.

**Anything visual.** No Playwright or Puppeteer is installed. Layout,
responsive behaviour and colour cannot be checked automatically; say so rather
than implying otherwise.

For PDFs there is a useful middle path: fetch the document and read it back —
the bytes can be asserted (`%PDF`, size, headers) *and* the rendered text
inspected, which has already caught a real bug (footers written below the
bottom margin silently added a blank page each).

## A reasonable order

1. `npm run lint` and `npx tsc --noEmit` — fast, catch most mistakes.
2. The `verify-*.mts` script for the area touched.
3. `check-authz.sh` for anything touching routes, layouts or authorization.
4. `check-definition-of-done.sh` before calling a feature finished.
5. A browser for anything behind a dialog or judged by eye.

## When a check fails

Establish whether it is *your* change before fixing it. Two failure modes here
look like regressions and are not:

- **Transient database timeouts.** A 500 on one page and a knock-on failure on
  the next, which pass when re-run. Probe the route directly before believing
  it.
- **A test encoding old behaviour.** When a deliberate product change makes an
  assertion wrong, update the assertion — but say plainly that a test was
  changed and why. `check-definition-of-done.sh` asserted "Add Student is
  offered" on a class page until registration moved to the students list.
