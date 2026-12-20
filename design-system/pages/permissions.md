# Page override: Permissions

Routes: `/schools/[id]/permissions` (stat cards, status filter, table, Grant Permission),
`/permissions/[permissionId]/slip` (A5 PDF slip). Components:
`components/permissions/*` (`grant-permission-dialog.tsx`, `permission-table.tsx`,
`permission-status-badge.tsx`, `mark-returned-button.tsx`, `text-parent-button.tsx`).

**Who and where:** any school member, often at the gate or office on a phone.
Two jobs: **grant permission** (student is leaving now) and **confirm return**
(student is back). Both must be fast on a phone.

## Status (derived, keep exact words)

`Not left yet` (warning) · `Out` (info) · `Overdue` (danger, with clock icon) ·
`Returned` (success). Status filter = segmented buttons on desktop, a horizontally
wrapping chip row on mobile (no sideways scroll), each with its count
("Out · 6", "Overdue · 2"). **Overdue first** in the default sort when any exist.

## Layout

- Stat cards (2 per row at 360): Out now · Overdue · Back today · This term. Tapping one applies the matching filter (only filters that exist today).
- Primary action: **Grant permission** (full width under the title on mobile).
- List: desktop table (Student · Class · Going to · Leaves · Back by · Status · Actions). Mobile card: name + status badge / class · going to / "Leaves 08:30 · Back by 17:00" (dates shown only when not today) / actions row.
- **Mark returned** is a 44 px button directly on each Out/Overdue card (not in a menu), with a confirm step that shows the student's name and the time that will be recorded ("Mark Uwase Aline returned at 14:32?"). After success the badge changes to Returned in place.
- **Slip** (PDF) and **Text parent** as secondary actions on the card (icon + label on mobile).

## Grant permission dialog (bottom sheet on mobile)

Order: **Student** (search picker, shows photo + class once chosen, "Change") → **Going to** → **Reason** → **Leaves** (defaults to now) → **Back by** → **Text Parent 1** (opt-in, cost line + Parent 1 warning) → **Grant permission** (sticky).

- **Date/time fields (adopted 26/11/2026, decision D2):** `type="datetime-local"` shows the phone's locale format, not DD/MM/YYYY. Replace the visible control with the shared `date-input` (DD/MM/YYYY) + a time field (`HH:mm`, 24-hour, Kigali), and **write the same combined value the action already receives** into a hidden input named `departsAt` / `returnsBy`. The server action and its parsing (`lib/permissions.ts`) do not change.
- Quick "Back by" chips under the field: **+1 hour · +3 hours · End of day (17:00) · Tomorrow 08:00**. They only fill the field.
- After success: toast + an inline "Permission granted. **Open slip**" so the slip can be printed or shown immediately.

## Overrides to MASTER

| MASTER rule | Here instead | Why |
| --- | --- | --- |
| Row actions may go in a "⋯" menu on mobile | **Mark returned is always a visible button** | It is the second main job of the page. |

## The slip (PDF)

`lib/pdf/permission-slip.ts` is not changed by this redesign (see `report-card-print.md`). Phase 5 downloads one slip before and after and compares: one A5 page, logo, same text.

## States

- None yet: "No permissions granted yet. **Grant permission**".
- Filter empty: "No students are out right now." (success tone for Overdue empty: "No one is overdue.").
