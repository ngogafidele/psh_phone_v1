# Designs

This folder stores visual references for Prime School Hub.

No design screenshots are currently stored here. When adding screenshots, use names that match implemented screens. Group them by whether the screen is functionally built or a `ComingSoon` placeholder (see `context/project-overview.md` and `lib/features.ts` for current status), so a stale screenshot doesn't get mistaken for finished behavior:

Built screens:

- `login.png` — `/login`
- `change-password.png` — `/change-password`
- `system-overview.png` — `/system`
- `school-dashboard.png` — `/schools/[schoolId]`
- `students-overview.png` — `/schools/[schoolId]/students`
- `students-class-roster.png` — `/schools/[schoolId]/students/classes/[classId]`
- `students-profile.png` — `/schools/[schoolId]/students/[studentId]`
- `staff-directory.png` — `/schools/[schoolId]/staff`
- `staff-profile.png` — `/schools/[schoolId]/staff/[staffId]`
- `discipline-dashboard.png` — `/schools/[schoolId]/discipline`
- `discipline-class-roster.png` — `/schools/[schoolId]/discipline/classes/[classId]`
- `discipline-student-profile.png` — `/schools/[schoolId]/discipline/students/[studentId]`
- `discipline-violations.png` — `/schools/[schoolId]/discipline/violations`

Coming-soon placeholders (all render the shared `ComingSoon` component — one representative screenshot is enough, per-feature ones are optional):

- `coming-soon-studies.png`, `coming-soon-attendance.png`, `coming-soon-permissions.png`, `coming-soon-reports.png`

Keep screenshots as references only. The source of truth for behavior remains the code, the Prisma schema (`prisma/schema.prisma`), `AGENTS.md`, and the rest of the `context/` files — a screenshot documents what a screen looked like when captured, not a spec to build toward.
