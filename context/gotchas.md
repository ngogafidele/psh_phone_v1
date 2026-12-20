# Gotchas

Things that have already cost someone an afternoon here. Each one is a real
incident, not a hypothetical — read this before debugging something that
"should just work".

## Prisma

### A unique violation does not say which index under the pg adapter

With `@prisma/adapter-pg`, a P2002 error has **no `meta.target`**. The index
is reported at `meta.driverAdapterError.cause.constraint.index` instead, e.g.
`"StaffMember_schoolId_staffNumber_key"` or `"User_email_key"`.

The `isUniqueViolation` helpers fall back to `true` when they find no target,
so code that checks `target` alone treats *every* unique violation as the one
it asked about. `app/schools/[schoolId]/(workspace)/staff/actions.ts` reads
both places. `students/actions.ts` and `app/system/school-actions.ts` still read only
`target`, which is harmless only while each write can break a single index.
`prisma/verify-staff.mts` asserts the index names the staff action relies on.

### A CHECK violation is P2039, and its name is only in the message

Under the same adapter, a CHECK constraint failure comes back as `P2039` with
no `constraint.index`; the constraint's name appears only in
`meta.driverAdapterError.cause.originalMessage` ("violates check constraint
"DisciplineSetting_redLine_range""). A verify helper that reads only the
index reports a bare `P2039`. `verify-report-notes.mts` and
`verify-red-line.mts` read both (2026-11-28).

### `prisma migrate dev` is interactive and can offer to reset

`migrate dev` prompts whenever it detects drift or a warning-worthy change, and
in a non-interactive shell it simply fails:

```
Error: Prisma Migrate has detected that the environment is non-interactive
```

Worse, when it *is* interactive, one of the options it offers is resetting the
database — which on this project means destroying real data. It also warns
about changes that cannot actually fail, e.g. adding `@@unique([id, schoolId])`
to a table whose `id` is already the primary key.

**Use this instead**, which never resets:

```bash
npx prisma migrate dev --create-only --name your_change   # writes SQL, applies nothing
# edit prisma/migrations/<stamp>_your_change/migration.sql if it needs a backfill
npx prisma migrate deploy                                  # applies it
npx prisma generate                                        # refresh the client
```

`migrate dev --create-only` can also simply hang (it creates a shadow
database on the pooled endpoint) and then finish later. If you give up on it
and write the SQL by hand, check `prisma/migrations` for a late folder from it
**before** running `migrate deploy`, or deploy applies both. That happened with
`add_school_feature_settings`, and it leaves shadow databases
(`prisma_migrate_shadow_db_*`) behind on the server.

Three of the migrations here were written by hand for exactly this reason —
see `add_student_number_prefix` (backfill between nullable and NOT NULL) and
`add_sms_messages` (the spurious unique-index warning).

### A compound unique key type-checks in a relation filter, then fails

`where: { chat: { schoolId_userId: {...} } }` passed `tsc` when the filter came from a variable typed `WhereUniqueInput`, and Prisma refused it when run ("Unknown argument"). A compound key works only in a `findUnique`-style `where`; in a relation filter, name the plain columns (`markSupportRead`, 2026-12-14).

### A new enum value needs a migration of its own

`ALTER TYPE ... ADD VALUE` works inside the transaction `migrate deploy`
wraps each migration in, but the new value cannot be *used* there: a CHECK or
default naming it fails with "unsafe use of new value". So
`20261128130000_student_status_expelled` only adds `EXPELLED`, and
`20261128131000_discipline_decisions`, whose CHECK names it, follows
(2026-11-28).

### A required column on a populated table needs three steps

Prisma generates a single `ADD COLUMN ... NOT NULL`, which fails on existing
rows. The working shape, as in `add_student_number_prefix`:

1. `ADD COLUMN` nullable
2. `UPDATE` to backfill — prefer deriving from data the rows already carry
3. `ALTER COLUMN ... SET NOT NULL`

### The database is a pooled Neon endpoint and will time out

Round trips are measured in seconds, not milliseconds, and `ETIMEDOUT` happens
under no particular load. Consequences:

- Use `TRANSACTION_OPTIONS` (`lib/constants.ts`) for any interactive
  `$transaction`; Prisma's 2s/5s defaults abort real traffic with `P2028`.
- **Any one-off script that mutates data needs a retry loop**, especially the
  cleanup half. A cleanup that fails on a timeout leaves fixtures in the
  database — this has happened.
- It can also be **unreachable for many minutes** (`P1001 Can't reach database
  server`) while the internet works, as on 2026-10-26. Work that does not
  need it can go on: `npx prisma migrate diff --from-empty --to-schema
  prisma/schema.prisma --script` writes the whole schema's SQL offline, from
  which a new migration's statements can be taken (as `add_marks` was);
  `prisma generate` needs no database either. Apply with `migrate deploy`, and
  check for drift with `--from-config-datasource`, once it answers again.

### RESTRICT and a cascade from School do not mix

Deleting a School cascades to its subjects and to the rows that reference
them, but a RESTRICT reference (`StaffAssignment`, `SubjectTeacher` and
`MarkSheet` to `Subject`; marks and sheets to the `User` who made them) is
checked when its target row goes, and the cascade may reach the subject first.
Cleanups in seeds and verify scripts therefore delete those rows explicitly,
before the subjects and the school (`prisma/seed.mts`, `verify-marks.mts`).

### PDFKit stores an image again on every call given its bytes

`doc.image(buffer, …)` parses the bytes and adds a new image to the file each time; only a string path is cached. An image drawn on many pages (the report card's logo and Rwanda's emblem, one card per page) must be opened once with `doc.openImage(buffer)` and that object passed to `doc.image` — see `openOnce` in `lib/pdf/report-card.ts`. Before that, a class's report cards carried a copy of the emblem per student.

## Next.js and Turbopack

### `npm run build` fails on Windows when the path is the wrong case

`next build` dies prerendering Next's own `/_global-error` or `/_not-found`:

```
Error [InvariantError]: Invariant: Expected workStore to be initialized.
This is a bug in Next.js.
```

It is not a Next.js bug and not your change. The folder on disk is
`D:\Ngoga\...`, but the editor or shell opened it as `d:\ngoga\...`. Windows
accepts both, so the bundler loads Next's own modules twice under two
spellings (a webpack build warns "multiple modules with names that only differ
in casing"), and the second copy never sees the request store the first set up.

Build from the correctly cased path and it passes:

```powershell
Set-Location -LiteralPath D:\Ngoga\forprod\schools_management_system
npm run build
```

Linux paths are case-sensitive, so a server build (see `DEPLOYMENT.md`) is not
affected.

### A stopped `next dev` can leave `.next/dev/types/validator.ts` half-written

`npm run build` compiled, then failed type-checking with
`.next/dev/types/validator.ts(170,6): error TS1003: Identifier expected.` on a
line that was only half a path. The dev server had been stopped mid-write
(2026-10-27). It is a generated cache: remove `.next/dev/types` and build
again; `next dev` writes it afresh on its next start.

### Renaming a route leaves stale generated types

`.next/types/routes.d.ts` is not always regenerated by the dev server, so
`PageProps<"/new/route">` fails to typecheck while the old path lingers. Fix:

```bash
npx next typegen
```

Note that with `routes.d.ts` deleted, `PageProps` silently falls back to a
permissive type and `tsc` passes — so a green typecheck right after a rename
may be meaningless. Regenerate, then typecheck.

### `tsc` fails on routes nobody touched while `next dev` is running

A freshly started `next dev` writes `.next/dev/types/routes.d.ts` listing only
the routes it has compiled so far, and `tsconfig.json` includes both it and the
full `.next/types/routes.d.ts`. `npx tsc --noEmit` then reports errors such as
`Type '"/schools/[schoolId]/studies"' does not satisfy the constraint
'AppRoutes'` in pages you did not change, and `next typegen` does not help.
Typecheck with the dev server stopped, or with `.next/dev` excluded (a
throwaway tsconfig that extends the real one).

### Turbopack dev can pin a stale copy of a server module

A change to `lib/pdf/student-roster.ts` kept producing the old output for
hours: page components hot-reloaded fine, but the module imported by a Route
Handler stayed on an old compile. `touch`, editing the route handler, and
`next typegen` all failed to shift it; it eventually resolved on its own.

It can also look like a 404: after `npm run build` ran between two `next dev` sessions (2026-12-15), every feature page under `(workspace)` (Students, Studies, Results) answered "Page not found" to a System Monitor while the dashboard rendered, though nothing in them had changed. Removing `.next/dev` and starting `next dev` again cleared it. Pages with a `loading.tsx` (the dashboard, Settings) answer 200 either way, so check the body, not the status.

If a server-only module's change is not showing up and the source is
demonstrably correct (`grep` for the old string — it will not be there),
suspect this before rewriting working code. A dev-server restart clears it.

### A browser on 127.0.0.1 never hydrates against `next dev`

Next 16 blocks its dev resources for origins not in `allowedDevOrigins`, and
`localhost` is the only one allowed by default. Opened at `http://127.0.0.1:3000`,
pages render but React never hydrates — a login form falls back to a native GET
submit, putting the password in the URL. The dev log says
`Blocked cross-origin request to Next.js dev resource`. Drive a browser at
`http://localhost:3000`. `curl` against 127.0.0.1 is unaffected, which is why the
shell suites still work there.

### A dev server left running across a `prisma generate` goes bad

After a schema change and `prisma generate` under a long-running `next dev`,
the server's workers crashed ("Jest worker encountered 2 child process
exceptions") and every page — even `/api/auth/csrf` — returned 500 with
"Invalid hook call … useInsertionEffect". It looks like a React-version
problem and is not: a fresh `next dev` serves the same code cleanly. Restart
the dev server after regenerating the client — and remember that
`npm run build` runs `prisma generate` first, so a build does it too.

Also: a background `next dev` that a tool reports as stopped can leave its
node child still listening on the port. Check `Get-NetTCPConnection
-LocalPort 3000` before assuming the port is free. It happened again on
2026-10-22: the orphan kept answering, but with its output pipe gone every
log write failed (`write EPIPE`), its workers died, and pages returned 500
with "Jest worker encountered 2 child process exceptions" — while the new
`next dev` had quietly refused to start ("Another next dev server is already
running"). Find the orphan with `Get-CimInstance Win32_Process -Filter
"Name='node.exe'"` (look for `next dev` and its start time) and end the tree
with `taskkill /PID <pid> /T /F`.

### Only one dev server per project directory

`next dev` refuses to start a second instance even on a different port, and
reports the PID of the running one. Reuse it rather than killing someone's
session.

## React

### A server function named `use…` fails lint as a hook

`react-hooks/rules-of-hooks` treats any function whose name starts with `use`
as a React hook, wherever it lives. Calling `useAccountLink()` from a Server
Action failed lint as "a React Hook called in a function that is neither a
component nor a hook". It was renamed `redeemAccountLink`. Name server-side
helpers with another verb.

### `setState` in an effect is a lint error, not a style preference

`react-hooks/set-state-in-effect` fails the build:

> Calling setState synchronously within an effect can trigger cascading renders

This rules out the usual "re-sync component state when a prop or the URL
changes" pattern. `roster-controls.tsx` and `staff-filters.tsx` both carry
comments explaining that they seed state from the URL once and deliberately do
not re-sync. `student-search.tsx` has the same note about not clearing on
navigation. Follow that; do not reach for an effect.

## Base UI

### Dialog content is not in the server HTML

Base UI mounts a dialog's contents only when it opens, so anything inside a
`<DialogContent>` — form fields, confirmation copy, previews — is absent from
`curl` output. This is easy to mistake for a bug: a check asserting on dialog
text will fail against a perfectly working page.

Verify the *trigger* over HTTP, and the underlying action at the data layer.
Anything that only exists inside an open dialog needs a real browser.

### A button that navigates needs telling it is not a button

```tsx
<Button nativeButton={false} render={<Link href={...} />}>
```

Without `nativeButton={false}` Base UI warns that native button semantics are
lost. See `components/dashboard/coming-soon.tsx`.

## ExcelJS

### A sheet named "History" throws

Excel reserves the sheet name "History", and `workbook.addWorksheet("History")`
throws `The name "History" is protected`. A download route then answers 500
with an empty body, while its `?format=pdf` twin, built from the same tables,
works, because the PDF never makes sheets. The budget's change list is named
"Changes" for this reason (`lib/excel/budget.ts`, 2026-11-16). `safeSheetName`
does not guard against it.

### The import template already has 1,001 rows

The template's Gender and Status dropdowns are set per cell for rows 2–1001,
and every cell touched creates its row. So `worksheet.addRow()` on a template
appends at **row 1002**, not row 2. A person typing in Excel starts at row 2
and is unaffected, but a test that fills the template with `addRow` gets row
numbers in the thousands in its error messages. Use `getRow(2)` onwards if the
row numbers matter. The parser skips rows that are blank in every cell, so the
empty validated rows are never read as students.

### A blank cell must reach the schema as `""`, not `undefined`

The registration form posts every field, empty ones as `""`, and
`createStudentSchema`'s messages ("Enter a name.") are written for that.
Handed `undefined`, Zod answers "Invalid input: expected string, received
undefined" instead. The parser therefore writes `""` for a blank cell in a
column the file has. Status is the one exception: its default only applies to
`undefined`.

## PDFKit

### A `height` cap at the measured height drops the last line

`doc.text(value, { width, height, ellipsis: true })` with `height` set to
`heightOfString(value, { width })` rounded down, or otherwise a fraction under
it, cuts the final line and ends the one before with "…". The text looks
truncated although it fits. Pass no `height` when the text fits, and give a
real cap half a point of slack (`lib/pdf/permission-slip.ts`).

### The built-in fonts have no "−"

PDFKit's standard Helvetica uses the WinAnsi character set, which has no
U+2212 minus sign: "−10" printed as `" 10`. Use an ASCII hyphen for a
deduction (`lib/pdf/discipline-report.ts`). The same goes for any character
outside WinAnsi — check the rendered page, not the source.

### Writing below the bottom margin

Writing below the bottom margin starts a new page, which is how a one-page
slip once came out as three. Measure first and fit, rather than drawing and
hoping; the roster's footers drop the margin for the same reason.

## Module resolution

### `@/` works in the app, not in scripts

`prisma/*.mts` and `scripts/*.mjs` run under plain `node`, which has no idea
about the `@/` alias. Modules those scripts need therefore use **relative
imports with explicit `.ts` extensions**:

```ts
import { DISCIPLINE_STARTING_POINTS } from "./constants.ts";
```

That applies to `lib/academic-year.ts`, `lib/academic-levels.ts`,
`lib/discipline.ts`, `lib/staff.ts`, `lib/constants.ts` and the
`lib/messaging/` modules. Everything else uses `@/`, and a script importing one
of those will die with `ERR_MODULE_NOT_FOUND: Cannot find package '@/lib'`.

A bare package import (`@prisma/adapter-pg`) also fails if the script lives
outside the project directory — node resolves from the file, not the cwd.

## SwiftQom and MTN

- **SwiftQom's own gateway fails too.** On 2026-10-26, 06:44–09:32 Kigali time, every text one school (ETAG TSS) sent failed with `UPSTREAM_STATUS_503: {"error":"token storage unavailable"}` and "sent at" `0001-01-01` (never sent on), while texts that evening were delivered. Nothing was wrong with the app or the wording; it was SwiftQom's link to the operator. Our row says Accepted until someone presses Check. Since 2026-10-27 a failed text is refunded and can be sent again.
- **"Texted" is not "arrived".** A real account-link SMS was accepted by SwiftQom and shown as "Texted to …", then blocked by MTN's bulk-SMS firewall ("Web Page Blocked!", `attack_ID 20000008`) — most likely because its text held `http://localhost:3000/…`. Nothing in the send reply says so; only `checkDelivery` (`POST /sms_status`) does. Expect every SMS sent from development with a `localhost` link to be blocked. Details in `context/swiftqom-api.md`.

## Pindo

- **Every new `SmsMessage` must name its `provider`.** The column has no default on purpose. A raw `INSERT` in a verify script that leaves it out now fails on the NOT NULL before reaching the CHECK it meant to test.
- **The webhook is public.** `/api/webhooks/pindo/<secret>` has no session, and Pindo signs nothing, so `PINDO_WEBHOOK_SECRET` is the only guard. Under 32 characters, or unset, the route answers 404 to everything. Changing it means changing the URL in Pindo's dashboard too.
- **Both servers share one webhook URL.** Reports for the other server's messages arrive, match nothing and are answered 200. The testing server runs no automatic delivery check (`SMS_DELIVERY_SWEEP=off`), so while the webhook points at production, the testing server's Pindo messages settle only through Check.
- **Pindo's 403 names the account's email.** `errorFrom` in `lib/messaging/pindo.ts` takes addresses out of every reason; keep it that way, since the text becomes a failure reason a school reads.
- **`ACCEPTED` lasts minutes.** Live texts were still `ACCEPTED` 90 seconds after sending and `DELIVRD` within about 4.5 minutes, which is why the fallback check waits 10 minutes.
- **Pindo needs both values to count as configured**: `PINDO_API_TOKEN` and `PINDO_SENDER_ID`. With only the token, the SMS Provider panel shows it as not set up.

## Resend

- **A key from another Resend team sees no domains.** The first key in `.env` listed 0 domains although primeschoolhub.com was verified: it had been made in a different team. Sending from the domain would have been refused. A sending-only key cannot list domains at all (401 `restricted_api_key`), which is how to tell it is the right, limited kind.
- **The "New tracking subdomain" page is not where tracking is switched off.** It creates a tracking subdomain, and its click-tracking box starts ticked. Tracking is a domain setting (`click_tracking`/`open_tracking`, readable with a full-access key at `GET /domains/{id}`); both were already false.

## Sentry

- **v11 collects nearly everything unless told not to.** Request and response bodies, headers, cookies, query strings, database query parameters and local variables in stack frames are all on by default under `dataCollection`; `sendDefaultPii` is gone. Every kind is switched off in `SENTRY_DATA_COLLECTION` (`lib/sentry-scrub.ts`), and `tests/unit/sentry-scrub.test.mts` pins that list (2026-12-05).
- **Sentry's own console capture lost the route of every thrown error.** Next logs a thrown request error as `console.error("⨯", error)` before `onRequestError` runs. `captureConsoleIntegration` captured the log first, and the SDK reports an error *object* only once, so `onRequestError`'s report — the one with the route and URL — was silently dropped. Dropping the log in `beforeSend` made it worse: by then the object was marked as reported, so the error vanished altogether. An integration's `processEvent` was no good either: `event.logger = "console"` is set by a scope processor that runs after integrations. Hence `lib/sentry-console.ts`, which never captures that log (2026-12-05).
- **Source lines are sent with every stack frame** (`frameContextLines`, 5 by default). They are code, not data — but a test that writes a fake phone number into its own source sees it "leak" through them. Search an event for real data in `request`, `extra`, `user` and `breadcrumbs`, not the whole JSON.
- **Deleting a route while `next dev` ran** left `.next/dev/types/validator.ts` importing it, and `npm run build` failed type-checking with `Cannot find module '../../../app/<route>/route.js'`. Remove `.next/dev/types` and build again.

## Windows

- **`$env:X = ''` in Windows PowerShell removes X**, it does not make it empty. To start a server with SMS off (`SWIFTQOM_API_KEY` empty, so the log driver is used), that means Next then loads the **real** key from `.env` and texts real parents. Next fills a variable from `.env` only when it is undefined, so pass an empty value from Node instead (`spawn(process.execPath, [".../next/dist/bin/next", "start"], { env: { ...process.env, SWIFTQOM_API_KEY: "" } })`), and point `SWIFTQOM_API_URL` at a closed port as well.
- **The project folder is `D:\Ngoga`, not `D:\ngoga`.** Node's module cache is case-sensitive even where Windows is not, so started from the wrong spelling `next build` loads Next twice and every static page fails to prerender with "Expected workStore to be initialized. This is a bug in Next.js." `npm run build` goes through `scripts/next-build.mjs`, which starts from the true spelling; a bare `npx next build` from `d:\ngoga` still fails. If `next dev` or `next start` ever shows the same error locally, open the folder as `D:\Ngoga`.
- **`process.env.X = undefined` stores the string "undefined".** A test that restores environment values must `delete` the absent ones.
- **Tracked files have CRLF line endings** in this checkout (`core.autocrlf=true`); files created fresh have LF. A scripted multi-line find-and-replace written with `\n` silently matches nothing in a tracked file. Normalise to `\n` first and write back with the file's own endings, or use the editor.
- **Git Bash rewrites arguments that start with `/`** into Windows paths before a program sees them: `node script.mjs /set-password/abc` received `C:/Program Files/Git/set-password/abc`, so a headless browser opened the wrong address and the test looked like a broken page. Prefix the command with `MSYS_NO_PATHCONV=1`, or build the URL inside the script. `curl "$BASE/..."` is unaffected, because the argument does not start with `/`.
- Moving or deleting a directory the dev server is watching can fail with
  `Permission denied`. Copy the files, verify, then remove the originals.
- `git mv` refuses on untracked files ("source directory is empty").
