<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->



# Project Overview

## About The Project

Prime School Hub is a multi-school operational application, owned and operated by the company Prime Systems Hub (the product is "School", the company is "Systems"), for managing students, classes, staff, attendance, discipline, studies, permissions, and reports. It uses Next.js 16 App Router, React, TypeScript, Tailwind CSS 4, shadcn/ui primitives, PostgreSQL, Prisma 7, NextAuth v4, Zod, React Hook Form, Recharts, and PDFKit.

## School Isolation

School-owned rows carry `schoolId`. Cross-school relations use composite foreign keys containing `(id, schoolId)` where appropriate, so a student, class, staff member, attendance row, or discipline record cannot be accidentally connected to another school.

System Monitors can access the system estate. School administrators and staff operate only inside active school memberships. The server resolves access through `lib/authz.ts`; a URL, form field, or client state is never an authorization grant.

## Pages

```text
/                         Entry/login routing
/login                    Login form
/change-password          Temporary-password completion
/set-password/[token]     Account link: choose a password
/system                   System Monitor school overview
/schools/[schoolId]       School dashboard and protected workspace
/schools/[schoolId]/students
/schools/[schoolId]/staff
/schools/[schoolId]/attendance
/schools/[schoolId]/discipline
/schools/[schoolId]/studies
/schools/[schoolId]/timetable
/schools/[schoolId]/permissions
/schools/[schoolId]/reports
```

## Core Capabilities

- Manage schools and school memberships.
- Manage academic years, terms, physical classes, and student enrollments.
- Manage students, guardians, statuses, and class rosters.
- Manage staff members, accounts, assignments, attendance, and leave requests.
- Record and review discipline violations with term-aware deductions and audit fields.
- Provide school dashboard, studies, permissions, and reporting surfaces.
- Enforce temporary-password and active-account rules through shared authorization helpers.

## Roles

| Role | Access |
| --- | --- |
| System Monitor | System-level school view and access to schools according to system policy. |
| School Admin | Full administration inside an authorized school. |
| Staff | Day-to-day school workflows allowed by the current feature. |

## Success Criteria

- Every school-owned query and mutation is scoped to an authorized school.
- Cross-school relations are rejected by both application authorization and database constraints.
- Student enrollment history is preserved rather than overwritten.
- Discipline and attendance actions retain an accountable recording user.
- Staff assignments, attendance, and leave remain school-scoped and auditable.
