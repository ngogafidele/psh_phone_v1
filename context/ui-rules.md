# UI Rules

## Overall Feel

The application is an institutional school operations tool serving Rwandan schools. Favor calm, structured, accessible screens with clear hierarchy, compact tables, quick scanning, and obvious status states. Restrained corners (`--radius: 0.5rem`) and a slate/blue palette (see `context/ui-tokens.md`) are deliberate — this is not a playful or consumer-facing product.

## Navigation

- Use the existing `system-header.tsx` for System Monitor pages and `school-header.tsx` + `school-sidebar.tsx` for school workspaces.
- Keep school navigation role-aware and school-scoped: nav items and their enabled/disabled state come from `lib/features.ts`, not hardcoded per page. A disabled feature (`enabled: false`) still appears in navigation — muted, not hidden — and its route still exists and renders `ComingSoon`.
- Preserve the mobile sidebar trigger and existing breadcrumbs (`components/layout/breadcrumbs.tsx`).
- A school user (admin or staff) has no cross-school page at all — no `/system`, no `/schools` list. Do not add a link back to either for a school user; only a System Monitor gets a labelled "All schools" link while inside a school.
- Do not introduce a second navigation model or unrelated landing-page patterns.

## Page Structure

- Use the existing `PageHeader`, cards, stat cards, empty states, error states, and table skeletons (`components/shared/*`).
- Keep page sections spaced consistently with the current feature pages (Students, Staff, Discipline — use these as the reference, not the `ComingSoon` placeholder pages, when building new functional screens).
- Show school, academic year, and term context where it affects the result — e.g. discipline points and staff attendance are always term-scoped, so the current term must be visible wherever those numbers appear.

## Forms

- Use the local `Button`, `Input`, `Label`, `Select`/`NativeSelect`, `Dialog`, `Field`, and `Textarea` primitives.
- Keep forms compact and grouped by real school workflow (e.g. student core info vs. guardian info as separate groups in `add-student-dialog.tsx`).
- Show safe validation messages near the relevant field or form section — messages should never leak raw Prisma/database error text.
- Confirm destructive or history-affecting actions clearly (ending an assignment/enrollment, toggling a violation inactive, deciding a leave request) — these change auditable state, not just display state.

## Tables And Status

- Use the local table primitives (`components/ui/table.tsx`) and horizontal overflow wrappers for dense operational tables.
- Keep headers descriptive and cells readable at operational density — these are working tables for office staff, not marketing content.
- Use badges and semantic tokens (`--success`/`--warning`/`--danger`/`--info` and their `-strong`/`-soft` variants) for active/inactive, attendance, leave, enrollment, and discipline status. Never invent a new raw hex color for a status meaning one of these tokens already covers.
- Do not rely on color alone for attendance, violation, or permission states — pair color with a label or icon (e.g. a status badge shows both a tint and text, not just a colored dot).
- Provide meaningful empty and loading states (`EmptyState`, `TableSkeleton`) for every list/table view, including ones with zero expected rows on a fresh school.

## Accessibility

- Preserve visible `:focus-visible` rings from `app/globals.css` (a solid 2 px `--ring` outline, or `focus-visible:ring-2 focus-visible:ring-ring`; never a half-transparent ring) — every interactive element must keep this, including custom-rendered nav-as-button links.
- Use labels and semantic controls for forms and filters (`Label`/`Field` primitives, not bare placeholder text as the only label).
- Do not rely on color alone for attendance, violation, or permission states.
- Keep dialogs keyboard accessible and retain clear close/cancel actions — this applies to every `Dialog`-based flow (create class, add student, record violation, assignment, leave decision).
