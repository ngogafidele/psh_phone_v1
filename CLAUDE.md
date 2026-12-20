# Project Overview

## About The Project

Prime School Hub is a multi-school operational application, owned and operated by the company Prime Systems Hub (the product is "School", the company is "Systems"), for Rwandan schools, managing students, classes, staff, attendance, discipline, guardian messaging, studies, permissions, and reports. It uses Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, shadcn/ui primitives on `@base-ui/react`, PostgreSQL, Prisma 7 (`@prisma/adapter-pg`), NextAuth v4, Zod, React Hook Form, Recharts, PDFKit, ExcelJS, and Cloudinary (profile photos and school logos). Guardian SMS goes through SwiftQom, with Pindo as a backup a System Monitor switches to by hand; account-link emails go through Resend.

## Context Files

`context/` holds the detailed reference, and the code is always the source of truth. Start with `context/README.md`, then read `project-overview.md` and `gotchas.md`. Use `architecture.md` for where things live and the data model, `verification.md` for how to check a change, and `swiftqom-api.md` for the SMS provider's live API (it differs from their published docs). After feature work, update `progress-tracker.md` and `ui-registry.md`.

## School Isolation

School-owned rows carry `schoolId`. Cross-school relations use composite foreign keys containing `(id, schoolId)` where appropriate, so a student, class, staff member, attendance row, or discipline record cannot be accidentally connected to another school.

System Monitors can access the system estate. School administrators and staff operate only inside active school memberships. The server resolves access through `lib/authz.ts`; a URL, form field, or client state is never an authorization grant. Unauthorized access to a school or record returns 404, not 403.

## Pages

```text
/                         Entry/login routing
/login                    Login form
/change-password          Temporary-password completion
/set-password/[token]     Account link: choose a password
/system                   System Monitor school overview, SMS credit allocation
/system/finances          System Monitor only: the system's costs and revenue
/schools/[schoolId]       School dashboard and protected workspace
/schools/[schoolId]/students
/schools/[schoolId]/staff
/schools/[schoolId]/discipline
/schools/[schoolId]/messaging
/schools/[schoolId]/permissions
/schools/[schoolId]/attendance   Coming soon
/schools/[schoolId]/studies      The school's levels (each level's page holds its subjects) and classes (each class's page holds its marks, results, report-card remarks and report cards)
/schools/[schoolId]/timetable    Each section's bell schedule (periods, breaks, teaching days) each class's and teacher's week (/timetable/classes/[classId], /timetable/teachers/[staffMemberId]), downloads, and lessons needing cover; the DOS, admins and monitors edit the bell schedule and class timetables
/schools/[schoolId]/reports      Coming soon
/schools/[schoolId]/deleted      System Monitor only: soft-deleted students, staff and discipline records, with Restore
/schools/[schoolId]/settings     School Admin and System Monitor: the school's profile and academic calendar (current term, next year)
```

`lib/features.ts` is the single source of truth for which features are enabled.

## Core Capabilities

- Manage schools and school memberships.
- Manage academic years, terms, physical classes, and student enrollments.
- Manage students, guardians, statuses, and class rosters, with Excel import and PDF roster downloads.
- Manage staff members, accounts, assignments, attendance, and leave requests.
- Record and review discipline violations with term-aware deductions and audit fields.
- Send SMS to guardians (broadcasts and opt-in discipline notices), with per-school credit wallets and delivery tracking.
- Grant students permission to leave the school and record their return.
- Set each section's bell schedule: period length, teaching days, breaks, and days that run differently, place each class's lessons (subject and teacher per period, no teacher in two classes at once), see each teacher's week, download timetables, and see lessons needing cover when a teacher is on leave (Timetable).
- Manage the subjects of each level the school teaches, enter marks, see class results, and download student report cards (term and annual) with typed remarks and decisions.
- Upload student and staff profile photos and a school logo.
- Call a guardian from a touch device.
- Enforce temporary-password and active-account rules through shared authorization helpers.

## Roles

| Role | Access |
| --- | --- |
| System Monitor | System-level school view, SMS credit allocation, and access to schools according to system policy. |
| School Admin | Full administration inside an authorized school. |
| Staff | Day-to-day school workflows allowed by the current feature. |

## Success Criteria

- Every school-owned query and mutation is scoped to an authorized school.
- Cross-school relations are rejected by both application authorization and database constraints.
- Student enrollment history is preserved rather than overwritten.
- Discipline and attendance actions retain an accountable recording user.
- Staff assignments, attendance, and leave remain school-scoped and auditable.
- Every SMS is written to the outbox before sending, and its credits are reserved under a lock.

## Verification

Run `npm run lint`, `npm run build`, and `npm test`. For database work, also run the relevant `prisma/verify-*.mts` script with `node`. `context/verification.md` has the full list and the authorization shell checks.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
