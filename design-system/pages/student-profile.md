# Page override: Student profile

Route: `/schools/[id]/students/[studentId]` (also the discipline profile at
`/discipline/students/[studentId]`, which follows `discipline.md`). Components:
`profile-photo.tsx`, `edit-student-dialog.tsx`, `call-guardian-button.tsx`,
enrolment history.

**Who and where:** admins, Head Teacher, DOS, teachers. Usually opened from search to
call a parent, check a class or record something. One student, one screen.

## Layout (mobile first)

1. **Identity block:** photo (72 px mobile / 96 px desktop, fixed square box, initials fallback), full name (h1), student no. (mono), status badge, current class + year. Edit (admin) as an outline button; photo change via a small camera button on the photo.
2. **Parent 1 card, directly under identity:** name, relationship, phone, and two 44 px actions: **Call** (`tel:` — touch devices, for the roles that have it today) and, where the page already offers it, a text action. If the phone is unusable, the card shows the warning badge (see `students-list.md`) instead of the Call button and an **Edit phone** link for admins.
3. Parent 2 (collapsed under "Other guardian" on mobile if present).
4. **Details** as a definition list (2 columns ≥ md): gender, date of birth (DD/MM/YYYY), registered on, etc.
5. **Enrolment history**: newest first, a vertical list on mobile (class · year · from–to · status), a table on desktop. Ended rows in muted text; never hidden.
6. Links to the student's **Discipline**, **Marks / report cards** and **Permissions** for this student, as a row of cards or a "More about this student" list, shown only for features the user can see.

Desktop (≥ lg): two columns: left = identity + Parent cards (sticky), right = details, history, links.

## Overrides to MASTER

| MASTER rule | Here instead | Why |
| --- | --- | --- |
| One primary action per screen | **Call Parent 1** is the visual primary on touch devices; Edit is secondary | Calling is the most frequent reason to open the page on a phone. On desktop (no `tel:`), Edit is primary. |

## States

- Soft-deleted or other-school student → 404 (unchanged).
- No photo: initials on `--primary-soft` with `--primary` text (≥ 4.5:1).
- Loading: identity skeleton + two card skeletons.

## Print

Browser print: identity + parents + details + history, no buttons. (The downloadable profile stays the existing Excel/PDF export.)
