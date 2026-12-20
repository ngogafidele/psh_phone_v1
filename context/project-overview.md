# Project Overview

## About The Project

Prime School Hub is a multi-school operational application, owned and operated by the company Prime Systems Hub (the product is "School", the company is "Systems"), for managing students, classes, staff, attendance, discipline, studies, permissions, and reports. It targets Rwandan schools specifically — the academic calendar (`lib/academic-year.ts`) is built around the Rwandan school year, which runs September to August and is named across both calendar years (e.g. `2026-2027`).

Stack: Next.js `16.3.5` (App Router), React `19.2.8`, TypeScript, Tailwind CSS `4`, shadcn/ui primitives on top of `@base-ui/react`, PostgreSQL via Prisma `7.10.0` (`@prisma/adapter-pg`), NextAuth `4.24.15` with bcrypt, Zod `4` + React Hook Form `7`, Recharts, PDFKit and ExcelJS. Cloudinary holds photos and logos, Resend sends account-link emails, and SMS goes through SwiftQom, with Pindo as a backup a System Monitor switches to by hand. See `context/library-docs.md` for how each is actually wired into this repo and `context/architecture.md` for the data model.

Seven features are built, or partly built, as of this writing: **Students**, **Staff**, **Discipline**, **Messaging** (SMS to the parents a school administrator chooses), **Permissions** (students allowed to leave the school, and their return), **Timetable** (each section's bell schedule, each class's and teacher's week, downloads, and lessons needing cover while a teacher is on leave) and **Studies** (each level's subjects with their maximum marks, each class's marks and results per term, and student report cards per term and per year, with typed remarks and end-of-year decisions). **Attendance** (a daily student attendance register, distinct from staff attendance) and **Reports** are routed — the pages exist and pass authorization — but render the shared `ComingSoon` component (`components/dashboard/coming-soon.tsx`) instead of real functionality, and have no dashboard tile or sidebar entry until they are built. `lib/features.ts` is the single source of truth for which of the nine features are enabled; check it before assuming a feature is live.

## School Isolation

School-owned rows carry `schoolId`. Cross-school relations use composite foreign keys on `(id, schoolId)` — enforced via `@@unique([id, schoolId])` plus a composite `@relation` on the child — so a student, class, staff member, attendance row, or discipline record cannot be accidentally (or maliciously) connected to another school. This is a database-level guarantee, not just an application convention; see the comment block at the top of `prisma/schema.prisma`.

System Monitors can access the entire school estate. School administrators and staff operate only inside active school memberships (`SchoolMembership.isActive`). The server resolves access through `lib/authz.ts`; a URL segment, hidden form field, or client state is never treated as an authorization grant — every protected page and Server Action re-derives the school from the database via `requireSchoolAccess` / `getSchoolAccess`.

Unauthorized access to another school's data returns **404, not 403** — the app doesn't reveal that a school ID or record ID exists at all to someone without access to it. This is deliberate (see the docstring on `requireSchoolAccess`) and is exercised end to end in `scripts/check-authz.sh`.

## Pages

```text
/                                                       Entry/login routing (redirects by role — see defaultLandingPath)
/login                                                  Login form
/change-password                                        Temporary-password completion (mustChangePassword gate)
/set-password/[token]                                   Account link: choose a password (public; the link is the proof)
/system                                                  System Monitor estate overview — all schools, create-school dialog
/system/support                                          Support chats from every school, shared by the System Monitors (404 for anyone else)
/system/finances                                         The system's costs and revenue (System Monitors only; 404 for anyone else)
/system/finances/budgets/[period]                        One four-month period's budget, e.g. /budgets/sep-dec-2026 (monitors only)
/system/finances/invoices                                Invoices to schools, with each one's PDF (monitors only)
/schools/[schoolId]                                      School dashboard (route group: (overview))
/schools/[schoolId]/students                             Students overview — stats, class cards, Create Class
/schools/[schoolId]/students/list                        School-wide roster — register students, search/filter/sort, enrolment status
/schools/[schoolId]/students/list/download               Route Handler — the roster as a PDF, honouring the same filters
/schools/[schoolId]/students/classes/[classId]           Class roster — enrol, drop, roster controls
/schools/[schoolId]/students/classes/[classId]/download   Route Handler — that class roster as a PDF
/schools/[schoolId]/students/[studentId]                 Student profile
/schools/[schoolId]/staff                                Staff directory — filters, stats
/schools/[schoolId]/staff/[staffId]                      Staff profile — assignments, attendance, leave panels
/schools/[schoolId]/discipline                           Discipline dashboard — classes with average points, term switcher
/schools/[schoolId]/discipline/classes/[classId]         Class discipline roster, sorted lowest points first
/schools/[schoolId]/discipline/students/[studentId]      Student discipline profile — current/starting points, history
/schools/[schoolId]/discipline/students/[studentId]/report   Route Handler — that student's discipline report as a PDF (?term=)
/schools/[schoolId]/discipline/violations                Manage violations (administrators, monitors, and a matron or patron configure; staff can view)
/schools/[schoolId]/attendance                           Coming soon (daily student attendance register)
/schools/[schoolId]/studies                              The school's levels by section, each with its subject count
/schools/[schoolId]/studies/[level]                      One level's subjects, e.g. /studies/primary-1 (admins, monitors and the DOS manage; staff view)
/schools/[schoolId]/studies/classes/[classId]            One class's marks for a term (?term=): each subject, its tests and how many marks are in
/schools/[schoolId]/studies/classes/[classId]/subjects/[subjectId]   A subject's mark sheet: add CATs and the exam, enter marks (its teachers, admins, monitors, DOS); read only for others
/schools/[schoolId]/studies/classes/[classId]/results    The class's results for a term: subject totals, term total, percentage, position
/schools/[schoolId]/studies/classes/[classId]/marksheet  The class's marksheet for a term (?term=): every subject's CAT, exam and total (TVET: FA, IA, CA, mark), term total, %, position; ?term=annual: each subject's term totals and the year's
/schools/[schoolId]/studies/classes/[classId]/remarks    The report cards' words (?term=<id>|annual): class teacher's remark, head teacher's comment, end-of-year decision
/schools/[schoolId]/studies/classes/[classId]/report-cards   Route Handler — report cards as a PDF (?period=<termId>|annual[&student=<id>]; inline)
/schools/[schoolId]/timetable                            Each section's bell schedule: periods, breaks and teaching days (every member views)
/schools/[schoolId]/timetable/bell-schedule/[section]    Edit one section's bell schedule (DOS, administrators, monitors; 404 otherwise)
/schools/[schoolId]/timetable/classes/[classId]          A class's week (every member views; DOS, administrators, monitors place lessons)
/schools/[schoolId]/timetable/teachers/[staffMemberId]   A teacher's week (every member views; leave dates to the teacher and managers)
/schools/[schoolId]/permissions                          Permissions log — grant permission to leave, status filters, mark returned
/schools/[schoolId]/reports                              Coming soon (generated reports across every feature)
/schools/[schoolId]/deleted                              What System Monitors deleted in this school, with Restore (monitors only)
/schools/[schoolId]/settings                             School profile (name, location, contacts, logo) and academic calendar (administrators and monitors)
```

All `/schools/[schoolId]/*` pages except the dashboard itself sit under the `(workspace)` route group and share `app/schools/[schoolId]/(workspace)/layout.tsx`; the dashboard sits under `(overview)`. Both are nested under `app/schools/[schoolId]/layout.tsx`, which is where `requireSchoolAccess` runs for the whole subtree.

Note: staff attendance and staff leave are **not** the same as the "Attendance" and "Permissions" feature cards above — those two cards are about student daily attendance (unbuilt) and students' permission to leave the school (built, `StudentPermission`). Staff attendance (`StaffAttendanceRecord`) and staff leave (`StaffLeaveRequest`) already exist and are reachable from a staff member's profile page as part of the (enabled) Staff feature.

## Core Capabilities

- Manage schools and school memberships (System Monitor only creates schools; `app/system/school-actions.ts:createSchoolAction`).
- Classify each school as **General Education** (Nursery, Primary and/or Secondary) or **TVET** (Level 3–5); the classification decides which levels its classes and subjects can be at, and a System Monitor can change it until the school has its first class.
- Manage academic years, terms, physical classes, and student enrollments, with the Rwandan Sept–Aug calendar centralized in `lib/academic-year.ts`.
- Register students (auto-assigned student numbers, `PREFIX+year+0001` with no separators), then enrol, move and drop them between classes as a separate step — enrolment history is ended, never overwritten, and a registered student with no class is a supported state.
- Look a student up from anywhere in the Students or Discipline features via the header search.
- Export a roster as PDF, school-wide or one class, honouring whatever filters are on screen.
- Manage staff members, optional login accounts, class/subject assignments, daily attendance, and leave requests (request + decision, each independently audited).
- Add staff with an optional login, reset a login's password, and switch a login between Staff and School Administrator.
- Edit a staff member's details and status (administrators and monitors, 2026-12-11): the login follows the name, email and phone; Resigned or Retired (with an end date) ends their posts and this year's lessons and the login's access here, Suspended ends the access only, back in post restores it, and a teaching position given up ends their teaching (`saveStaffDetails`, `lib/staff-edit.ts`).
- Give every new account, and every reset, a one-time account link (72 hours) to choose a password, instead of a temporary password; System Monitors see and copy unused links under System links on `/system`. A user with an email signs in with it and only chooses a password there; a phone-only user also chooses a username or an email to sign in with. Accounts may have an email, a Rwandan mobile, or both.
- Write to the System Monitors from a Support chat on every school page (administrators and staff, each their own chat); monitors answer at `/system/support`. Both can send images, which only they can see. Each side is emailed when a message waits 5 minutes. Messages disappear after 7 days.
- Run a per-school SMS wallet: administrators request SMS, and a System Monitor approves, rejects, allocates or reduces it.
- Record and review discipline violations with term-aware point deductions (school starts every student at 40 points per term — `DISCIPLINE_STARTING_POINTS` in `lib/constants.ts`) and required audit fields.
- Record one violation for a whole class at once (administrators, Discipline managers and System Monitors): a record for each student ticked, with Undo for the class. Or take points from the class for a written reason ("Deliberation") instead of a violation. Parent 1 of each student can be texted, after the sender confirms the number of SMS.
- Download a student's discipline report as a PDF for the current term or any earlier one (staff and administrators).
- Make a staff member a Discipline manager (administrators and monitors, on the staff profile): everything an administrator has in Discipline (violations list, red line, decisions including expulsion, whole-class violations, editing and deleting any record, the parent's text), but not the current term.
- Delete students, staff members and discipline records (System Monitors only; discipline records also administrators and Discipline managers). Deletion is soft: the row is kept and hidden everywhere, and a Deleted page per school restores it. Monitors can also delete unused account links from System links.
- Text a student's Parent 1 about a violation, opt-in per record, through an outbox that records what was sent, to whom, by whom, and whether it succeeded.
- Record students' permission to leave the school — where, why, from when, back by, and who gave it — and confirm their return. Out/overdue/returned are derived from the times, never stored.
- Manage the subjects of each level the school teaches: each subject belongs to one level, with a name, an optional code and its maximum marks per term there. Counts per level are derived, never stored.
- Enter marks per class, subject and term: any number of CATs and one exam, each out of any maximum, scaled 50/50 to the subject's maximum; see each class's results (subject totals, term percentage, position), derived from the marks, never stored.
- Download student report cards as a PDF, for a term or the whole year, for a whole class or one student; figures are worked out from the marks on each download, and the class teacher's remark, head teacher's comment and end-of-year decision are typed on a class's Remarks page (a ruled line to write by hand where nothing is typed).
- Set each section's bell schedule for the academic year (Timetable, stage 1): a period length per section (50 minutes by default), teaching days, the usual day's start, periods and breaks, and days that run differently; times and the day's end are worked out. The DOS, administrators and monitors edit. Each class's week (stage 2): a subject and, optionally, a teacher in each period, with a teacher booked in two classes at once refused, and each subject's periods counted against its periods a week. Each teacher's week, worked out from the classes they teach (stage 3); every class's and teacher's week as PDF or Excel, one at a time or all together; and, for the DOS, administrators and monitors, the lessons that need cover because their teacher is on approved leave or marked On leave.
- Let a System Monitor view a school as its administrators or staff see it (pages only; what the monitor may do is unchanged).
- Switch the system's SMS provider between SwiftQom and Pindo (System Monitor only, on `/system`; no automatic failover).
- Call a student's Parent 1 from a touch device (administrators, monitors and the head teacher).
- Switch features off or on for one school (System Monitor only): every feature but Students, including ones not built yet. Off hides the feature from the school's dashboard and sidebar (the monitor's too), refuses it to the school's users, and deletes nothing; the monitor can still open it by URL. Messaging off means the school sends no SMS at all.
- Download the blank Service Agreement between Prime Systems Hub and a school (System Monitor only, `documents/service-agreement.py`).
- Keep the system's costs (one-time, monthly or yearly) and revenue (optionally from a school), grouped by the school year's four-month periods and per school year (System Monitor only, on its own page `/system/finances`).
- Provide school dashboard and reporting entry points (Reports and student Attendance are routed, not yet implemented beyond `ComingSoon`; report cards live under Studies, not Reports).
- Enforce temporary-password and active-account rules through shared authorization helpers in `lib/authz.ts`.

## Roles

| Role | Enum value | Access |
| --- | --- | --- |
| System Monitor | `SystemRole.SYSTEM_MONITOR` | Global, cross-school role stored on `User.systemRole`. Sees every school (`/system`), can create schools, and can enter any school's workspace — but holds no `SchoolMembership` row. |
| School Admin | `SchoolRole.SCHOOL_ADMIN` | Per-school role stored on `SchoolMembership.role`. Full administration inside the one school they belong to: configuration (violations, classes), plus everything staff can do. |
| Staff | `SchoolRole.STAFF` | Per-school role. Day-to-day workflows the current feature allows (recording discipline violations, viewing rosters) but not configuration (e.g. cannot manage violations or change the current term). |

A user's `systemRole` and any `SchoolRole` are independent: a `SYSTEM_MONITOR` need not (and typically does not) also hold a `SchoolMembership`. A school user has **no cross-school page at all** — not `/system`, not a school list at `/schools` — so signing in drops them straight into their one school (or the first of several, per `defaultLandingPath` in `lib/authz.ts`).

## Demo / Seed Data

`prisma/seed.mts` populates three demo schools exercised by the verification scripts and shell checks:

- Kigali Heights Academy
- Rwamagana Girls School
- Nyamirambo Primary School

Demo accounts (seed password for all: `Password123!`):

- `monitor@sms.demo` — System Monitor
- `admin@kigaliheights.demo` — School Admin at Kigali Heights
- `staff@kigaliheights.demo` — Staff at Kigali Heights

The other two schools each have an admin and a staff login as well. `DEMO_ACCOUNTS.md` lists all seven. A production database is never seeded: its first System Monitor comes from `scripts/create-monitor.mts` (see `DEPLOYMENT.md`).

`scripts/print-school-ids.mjs`, `print-rwamagana-ids.mjs`, and `print-staff-ids.mjs` read these seeded IDs back out of the database for the shell-driven checks in `scripts/check-authz.sh` and `scripts/check-definition-of-done.sh`.

## Success Criteria

- Every school-owned query and mutation is scoped to an authorized school via `requireSchoolAccess`/`getSchoolAccess`, never a trusted client-supplied `schoolId`.
- Cross-school relations are rejected by both application authorization and database-level composite foreign keys.
- Student enrollment history is preserved (`StudentClassEnrollment.isActive`/`endedAt`) rather than overwritten.
- Discipline and attendance actions retain an accountable recording user (`recordedById`, `requestedById`, `decidedById` are required or intentionally nullable-until-decided, never dropped).
- Staff assignments, attendance, and leave remain school-scoped and auditable, following the same end-don't-delete pattern as student enrollment.
- Permission status (not left yet / out / overdue / returned) is always derived from `departsAt`/`returnsBy`/`returnedAt` (`permissionStatus` in `lib/permissions.ts`), never stored.
- Discipline points are always derived from records (`pointsFromDeductions` in `lib/discipline.ts`), never stored as a mutable running total.
