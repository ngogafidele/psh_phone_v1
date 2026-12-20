# Prime School Hub — Design System (Master)

> **How to use this file.** Building or changing a page? Read this file, then
> check `design-system/pages/<page>.md`. Where a page file says something
> different, the page file wins for that page. Everything else follows this
> file.
>
> **Source of truth for values is `app/globals.css`.** This document names the
> tokens and the rules for using them; it does not introduce new colours. If a
> value here and `globals.css` ever disagree, `globals.css` is right and this
> file is out of date.

Generated 2026-11-26 with the ui-ux-pro-max skill (style: *Data-Dense
Dashboard*, product: education / operations), then fitted to the existing
Prime School Hub brand. See "What the generator suggested and why it was not
taken" at the end.

---

## 1. Who this is for, and what that demands

| Fact | Design consequence |
| --- | --- |
| Most users are on **low-end Android phones** (360 px wide, slow CPU, 3G or patchy 4G, data they pay for). | Mobile is the baseline layout, not an adaptation. No new web fonts, no blur, no heavy client libraries, no decorative images. Every action works at 360 px with no horizontal page scroll. |
| Some users are on **shared office desktops** (8-hour sessions). | Desktop gets denser tables and more columns; it does not get different workflows. |
| Users are **School Admins, Head Teachers, DOS, teachers, office staff** and **System Monitors**. Many are not technical and use the app between lessons. | One obvious primary action per screen. Familiar labels kept exactly. Confirmation and saved state always visible. |
| The work is **institutional and auditable** (marks, discipline, permissions, SMS that costs money). | Calm, structured, high-contrast. Status always shown in words, not colour alone. Destructive or costly actions clearly separated and confirmed. |
| Schools **print** report cards, permission slips and lists. | Printed documents are server-made PDFs (PDFKit, `lib/pdf/*`) and are outside this design system's CSS. See §12. |

**Style:** *Calm operational.* A data-dense dashboard style, softened for
non-technical users: flat surfaces, 1 px borders, restrained radius, light
shadows only for things that float (menus, dialogs, sticky bars).

---

## 2. Brand (unchanged)

- **Product name:** Prime School Hub. **Company:** Prime Systems Hub. Never swap them.
- **Product logo:** `public/images/prime-school-hub-logo.svg` (blue-600 / navy / white). Use as supplied; do not recolour or stretch.
- **Per-school logo:** shown in the school header and on printed documents. It is the school's own brand: always show it on a white or very light surface, inside a fixed square box (no layout shift while it loads), `object-contain`, never cropped.
- **Colour family:** Tailwind slate + blue-600, navy sidebar. The logo uses the same hexes, which is why the palette must not drift.
- **Type:** Geist Sans / Geist Mono via `next/font` (self-hosted, no extra network request).
- **Two themes, by area, no toggle:** school pages are light; the System Monitor area (`/system`) is dark (`data-theme="monitor-dark"`). Keep it that way.

---

## 3. Colour tokens

All in `app/globals.css`, exposed as Tailwind utilities (`bg-primary`,
`text-muted-foreground`, `bg-success-soft`, …). **Components never use raw
hex or raw Tailwind palette colours for meaning.** (The one tolerated
exception is the per-feature accent classes in `lib/features.ts`; see §3.4.)

### 3.1 Light (school pages)

| Role | Token | Value | Use |
| --- | --- | --- | --- |
| Page background | `--background` | `#f8fafc` | Page canvas |
| Surface | `--card`, `--popover` | `#ffffff` | Cards, tables, dialogs, menus |
| Text | `--foreground` | `#0f172a` | Body and headings (17.9:1 on white) |
| Secondary text | `--muted-foreground` | `#64748b` | Labels, help text, captions (4.8:1 on white, 4.6:1 on background). **Never lighter.** |
| Primary | `--primary` / `--primary-hover` / `--primary-soft` | `#2563eb` / `#1d4ed8` / `#eff6ff` | The one main action, links, active nav, selected rows |
| Navy | `--navy`, `--navy-soft`, `--sidebar` | `#0f172a`, `#1e293b` | Sidebar, strong headers |
| Neutral surface | `--secondary`, `--muted`, `--accent` | `#f1f5f9` | Secondary buttons, hover rows, zebra |
| Border / input | `--border`, `--input` | `#e2e8f0` | Dividers, card edges. Inputs: see §6.2 (border must reach 3:1). |
| Focus ring | `--ring` | `#2563eb` | Every focusable element |

### 3.2 Status colours: three shades each, and the rule that matters

| Meaning | Graphic (`--x`) | Text / solid fill (`--x-strong`) | Tint (`--x-soft`) |
| --- | --- | --- | --- |
| Success | `#16a34a` | `#15803d` | `#f0fdf4` |
| Warning | `#d97706` | `#b45309` | `#fffbeb` |
| Danger | `#dc2626` | `#b91c1c` | `#fef2f2` |
| Info | `#0891b2` | `#0e7490` | `#ecfeff` |

- `--x` is for **graphics only**: dots, bars, chart series, icons beside text.
- `--x-strong` is for **any text**, and for any solid fill carrying white text.
- `--x-soft` is for **badge and callout backgrounds**, always with `--x-strong` text.
- `scripts/check-contrast.mjs` guards this palette. Run it after any colour change.

### 3.3 Dark (System Monitor `/system` only)

The existing `.dark` block. Primary becomes `#60a5fa`, borders `#334155`,
status `-strong` shades become the light tints (`#4ade80`, `#fbbf24`, `#fca5a5`,
`#22d3ee`). Every rule above applies with those values. Dialogs and menus pick
it up because the theme is matched on `:root`.

### 3.4 Feature accents

Each feature keeps its identifying accent from `lib/features.ts` (Students
blue, Staff violet, Discipline red, Messaging teal, Permissions amber, Studies
indigo, Attendance green, Reports cyan). Accents are **identity only**: the
icon chip on a dashboard card, the thin bar, the active sidebar edge. They
never carry status meaning, and never colour body text or buttons. Discipline's
red accent must not be confused with danger: a discipline page's primary button
is still `--primary`.

---

## 4. Typography

- **Family:** Geist Sans for everything; Geist Mono only for codes (student numbers, staff numbers, SMS IDs) where alignment helps.
- **Numbers in tables, marks, points, money and counts:** `tabular-nums`.

| Role | Size / line height | Weight | Tailwind |
| --- | --- | --- | --- |
| Page title (h1) | 20 px / 28 mobile → 24 px / 32 ≥ md | 600 | `text-xl md:text-2xl font-semibold tracking-tight` |
| Section title (h2) | 16 px / 24 → 18 px / 28 | 600 | `text-base md:text-lg font-semibold` |
| Card title (h3) | 16 px / 24 | 600 | `text-base font-semibold` |
| Body | 14 px / 20 (desktop), 16 px / 24 in form fields on mobile | 400 | `text-sm`; inputs `text-base md:text-sm` |
| Label | 14 px / 20 | 500 | `text-sm font-medium` |
| Help / caption | 13–14 px | 400 | `text-[0.8125rem]` or `text-sm text-muted-foreground` |
| Key figure (stat card) | 24 px / 32 → 30 px / 36 | 600 | `text-2xl md:text-3xl font-semibold tabular-nums` |

Rules:
- **Form inputs are 16 px on mobile** (`text-base md:text-sm`, as now). Below 16 px, some phone browsers zoom on focus.
- **Nothing below 12 px.** Badges and table meta may use 12 px (`text-xs`) only with `font-medium` and full-contrast colour.
- Headings go in order h1 → h2 → h3 with no skipped levels. One h1 per page, from `PageHeader`.
- Wrap rather than truncate. Where truncation is unavoidable (long names in a narrow cell), use `truncate` plus the full text in `title` and in the detail view.

---

## 5. Spacing, layout and breakpoints

- **4 px grid.** Use Tailwind steps 1, 2, 3, 4, 6, 8 (4–32 px). No arbitrary pixel values for spacing.
- **Rhythm tiers:** inside a control 8 px · between related fields 12–16 px · between cards 16 px · between page sections 24 px (mobile) / 32 px (desktop).
- **Page gutter:** 16 px at 360 px (`px-4`), 24 px ≥ md (`md:px-6`), 32 px ≥ xl. Content max width `max-w-7xl`.
- **Breakpoints (Tailwind defaults):** base = 360 px phone · `sm` 640 · `md` 768 (tablet; tables gain columns) · `lg` 1024 (persistent sidebar) · `xl` 1280.
- **Test widths:** 360, 412 (common Android), 768, 1280, 1440.
- **No horizontal page scroll at 360 px, ever.** A wide data grid (marks, results) may scroll inside its own bordered container, with the first column (student name) sticky. Nothing else scrolls sideways.
- Use `min-h-dvh`, not `100vh`.
- **z-index scale:** content 0 · sticky table header 10 · sticky action bar 20 · header 30 · sidebar sheet / dialog 50 · toast 100. No other values.

---

## 6. Components

These describe the **target** shape of the shared components in
`components/ui` and `components/shared`. Phase 3 standardises them. A page
never builds a one-off version of something listed here.

### 6.1 Buttons (`components/ui/button.tsx`)

| Variant | Look | Use |
| --- | --- | --- |
| `default` (primary) | `bg-primary` white text, hover `--primary-hover` | The one main action on a screen or dialog (Save marks, Record violation, Grant permission, Send). |
| `outline` | white, 1 px `--input` border | Secondary actions (Download, Cancel, Filter). |
| `secondary` | `--secondary` fill | Tertiary in-card actions. |
| `ghost` | no fill until hover | Toolbars, icon buttons, table row actions. |
| `destructive` | `--danger-soft` fill, `--danger-strong` text; solid `--danger-strong` only inside the confirming dialog | Delete, Drop student, End assignment, Reject. |
| `link` | primary text, underline on hover | Inline navigation in text. |

Sizing (the main change from today's 32 px default):
- **Touch devices:** every button is **at least 44 px tall** (`pointer-coarse:min-h-11`); icon buttons are 44 × 44.
- **Mouse devices:** default 36 px (`h-9`), `sm` 32 px for dense table toolbars.
- At least 8 px between adjacent tap targets.
- **Pending state:** while a Server Action runs, the button is disabled, shows a spinner, and its label becomes the present participle ("Saving…", "Sending…", "Recording…"). Its width stays the same; set a min-width if the label changes length.
- **Icon-only buttons** always have `aria-label`. A visible text label is preferred on mobile for anything but universal icons (close, more, search).
- A link that looks like a button uses `<Button nativeButton={false} render={<Link …/>}>`.

### 6.2 Inputs, selects and date fields

- **Height:** 44 px on touch (`pointer-coarse:h-11`), 36 px on mouse (`h-9`). Text 16 px on mobile.
- **Border (adopted 26/11/2026, decision D1):** a field's edge must reach **3:1** against its surface (WCAG 1.4.11). Today `--input` is `#e2e8f0`: 1.23:1 on white, so on a phone in sunlight an empty field is nearly invisible. Phase 3 sets **`--input: #8391a7`** (3.19:1 on white, 3.05:1 on `#f8fafc`; slate-400 `#94a3b8` is only 2.56:1). Dark theme: `--input: #64748b` (3.07:1 on the `#1e293b` card). Card and divider borders stay `--border` (`#e2e8f0`); they are decoration, not controls. Add both pairs to `scripts/check-contrast.mjs`.
- **Label above the field, always visible.** Placeholder is an example ("e.g. 0788 123 456"), never the label.
- **Required:** mark the label with a visible "*" and `aria-required`; explain once at the top of long forms.
- **Help text** sits below the field in `text-muted-foreground`; **error text** replaces it in `--danger-strong` with an icon, linked by `aria-describedby`, and the field gets `aria-invalid`. Validate on blur and on submit, not on every keystroke. After a failed submit, focus the first invalid field.
- **Keyboards:** phone numbers `type="tel" inputMode="tel"`; marks and counts `inputMode="decimal"` or `"numeric"`; email `type="email"`; set `autoComplete` on names, usernames and passwords.
- **Selects:** prefer `NativeSelect` on forms that are mainly used on phones. Android's native picker is faster and lighter than a custom popup. Use the Base UI `Select` only where it shows something a native select cannot (icons, two-line options).
- **Dates:** always `components/shared/date-input.tsx`: typed **DD/MM/YYYY** plus the browser picker. Never a bare `type="date"`, whose display format follows the phone's locale. Times are **Kigali time**, shown 24-hour `HH:mm`.
- **Phone fields:** accept 07XXXXXXXX or +2507XXXXXXXX (the server normalises). Show the expected shape in the help text.

### 6.3 Tables: `ResponsiveTable` with a mobile card view

Today, tables hide columns below `md` (Parent 1 phone, Contract), which hides
information on the devices most people use. Target pattern:

- **≥ md:** the existing `components/ui/table.tsx` table. Header row sticky inside its scroll container (`sticky top-0 z-10 bg-card`). Numeric columns right-aligned with `tabular-nums`. Row hover `bg-muted/60`. Whole row clickable only when it opens a detail page, and then the name cell is also a real `<a>`.
- **< md:** the same data as a **list of cards**, one per row: line 1 the primary identifier (name, bold) plus the status badge on the right; line 2 the 1–3 most important facts (class, number, phone) in `text-sm text-muted-foreground`; actions as a full-width row of 44 px buttons or a "⋯" menu. The card is the tap target for "open".
- Each table defines its columns once, and marks which ones the card shows (`card: "title" | "meta" | "badge" | "hidden"`), so the two views cannot drift.
- **Wide grids** (marks, results, report notes) are the exception: they stay grids on mobile, in their own `overflow-x-auto` container with a sticky first column and a visible "scroll →" hint when they overflow.
- Every table has: a caption or `aria-label`, an empty state (§6.8), a skeleton (§9), and, where the page has filters, a results count ("42 students").

### 6.4 Status badges (`StatusBadge`)

One component, one vocabulary. **Badge = soft tint + strong text + optional
leading icon (lucide, 14 px).** Never colour alone; the word is always there.

| Tone | Tokens | Labels it carries (keep these exact words) |
| --- | --- | --- |
| `success` | `success-soft` / `success-strong` | Active, Present, Approved, Returned, Delivered |
| `warning` | `warning-soft` / `warning-strong` | Not enrolled, Late, On leave, Awaiting approval, Pending, Not left yet, Accepted (SMS), Low balance |
| `danger` | `danger-soft` / `danger-strong` | Overdue, Absent, Failed, Rejected, Suspended, Full, Inactive |
| `info` | `info-soft` / `info-strong` | Out, Sending, Excused |
| `neutral` | `muted` / `foreground` | Graduated, Transferred, Resigned, Retired (staff, and violations), Cancelled, Switched off (subjects, features) |

- 24 px tall (`h-6`), `text-xs font-medium`, `rounded-md`, `px-2`. Not interactive (if it is a filter, it is a button with `aria-pressed`).
- Labels come from the existing label maps (`PERMISSION_STATUS_LABELS`, `SMS_STATUS_LABELS`, `creditRequestStatusLabel`, …). The badge maps **status → tone**; it never rewrites the words.
- Discipline points use `components/discipline/points-badge.tsx` and keep its four bands and thresholds (≥ 90% success · ≥ 75% neutral/primary · ≥ 50% warning · below that danger). The number is the label; the band is never the only signal.

### 6.5 Cards and stat cards

- Card: `bg-card`, 1 px `--border`, `rounded-xl` (12 px), padding 16 px (mobile) / 20–24 px (desktop), **no shadow** on static cards. No hover lift. A clickable card gets `hover:border-primary/40 hover:bg-primary-soft/40` and a visible focus ring, and is a real link.
- Stat card (`components/shared/stat-card.tsx`): label (`text-sm text-muted-foreground`) → figure (§4 key figure) → optional one-line context ("of 412 students", "this term"). 2 per row at 360 px, 4 per row ≥ lg. A stat that links somewhere says so with a chevron.

### 6.6 Page header (`components/layout/page-header.tsx`)

Order: breadcrumbs (≥ md; on mobile a single "← Parent" back link) → h1 → one-line
description (optional) → context chips (school year, **current term** wherever
term-scoped numbers appear) → actions. On mobile the primary action is
full-width under the title; secondary actions collapse into a "More" menu
(downloads go there as "Download ▾").

### 6.7 Dialogs and sheets (`components/ui/dialog.tsx`, `sheet.tsx`)

- **< sm (phones):** dialogs open as a **bottom sheet**, full width, max height 90 dvh, with the body scrolling and the **footer actions sticky** at the bottom. The keyboard must not cover the submit button.
- **≥ sm:** centred dialog, `max-w-lg` (forms) or `max-w-2xl` (pickers/previews), radius `rounded-xl`.
- Always a visible close button (44 px on touch) and a Cancel action; Esc closes; focus starts on the first field and returns to the trigger on close.
- Backdrop `bg-black/50`, **no backdrop blur** (it is slow on low-end phones).
- A dialog with unsaved input asks before closing ("Discard this violation?").
- Footer order: Cancel (outline) left, primary right; on mobile stacked, with the primary on top.
- Destructive confirms say what will happen in words ("Drop Jean from S2 A? Their enrolment ends today; history is kept.").

### 6.8 Empty, loading and error states

- **Empty** (`components/shared/empty-state.tsx`): icon (muted, 32 px), one-sentence explanation of *why* it is empty, and the action that fills it if the user is allowed ("No classes yet. **Create class**"). With filters active: "No students match these filters. **Clear filters**".
- **Loading:** see §9.
- **Error** (`components/shared/error-state.tsx`): what failed in plain words, a **Try again** button, and no raw error text. The database can time out; "Try again" is often the real fix.
- **Not found:** unauthorized pages keep rendering Next's not-found (404). Never a "you don't have access" page.

### 6.9 Toasts (`sonner`, `components/layout/app-toaster.tsx`)

- Success: 4 s, plain sentence naming the thing ("Marks saved for S2 A, Mathematics."). Error: stays until dismissed, says what to do next.
- Bottom-centre on mobile (above any sticky bar), bottom-right on desktop. `aria-live="polite"`; never steals focus.
- A toast is never the *only* record of a result that matters: saved state also shows on the page (§8).
- Bulk or reversible actions offer **Undo** in the toast where an undo action already exists (whole-class violation).

### 6.10 Navigation

- **Desktop (≥ lg):** persistent navy sidebar (`school-sidebar.tsx`), active item with the feature accent edge plus `aria-current="page"`.
- **Mobile:** header with menu button (44 px) opening the sidebar as a sheet from the left; school logo + school name in the header (name truncated, logo fixed 32 px box). Do not add a bottom tab bar (the role-dependent feature set changes too much per school).
- The header student search stays reachable on mobile as an icon button that expands to a full-width field.
- Add a **"Skip to main content"** link as the first focusable element.
- Every key screen keeps its own URL (filters in the query string, as now), so Back works and links can be shared.

### 6.11 Icons

- **lucide-react only** (already used everywhere). Ignore the skill's Phosphor default; mixing sets breaks consistency.
- Sizes: 16 px inline / in buttons, 20 px in nav, 32 px in empty states. Stroke 2 (lucide default).
- No emoji as icons.

---

## 7. Motion

- 150 ms for colour/opacity changes, 200 ms for dialogs and sheets (enter), 150 ms (exit). `ease-out` in, `ease-in` out.
- Animate only `opacity` and `transform`. No hover lifts, no bouncing, no stagger on lists.
- `motion-reduce:` removes all non-essential motion; dialogs then simply appear.
- Nothing ever blocks input while animating.

---

## 8. Feedback and "saved" state

For any screen where people enter data (marks, remarks, attendance, settings):
- A visible state line near the save button: **"Unsaved changes"** (warning tone) → **"Saving…"** → **"Saved 14:32"** (success tone, Kigali time) or **"Not saved. Try again."** (danger tone).
- Changed-but-unsaved cells or fields get a subtle `--warning-soft` background.
- Leaving the page with unsaved changes asks first (`beforeunload` for full navigation).
- After success the user can see the result on the page itself, not only in a toast.

---

## 9. Performance on low-end phones and slow networks

- **Route loading:** every page with a database read has a `loading.tsx` skeleton that matches the final layout (no layout jump when data arrives). Skeleton = `bg-muted` blocks with a `motion-safe:animate-pulse`.
- **Buttons give feedback within 100 ms** (pending state), because the server round trip can take seconds on this database.
- **Images:** Cloudinary via `CldImage` with explicit `width`/`height` and a size that matches display (avatar 40–96 px, logo ≤ 128 px), `f_auto`/`q_auto`. Below-the-fold images lazy.
- **No new dependencies** for UI polish. No web fonts beyond Geist. No `backdrop-blur`, no large box-shadows on scrolling lists, no client-side charts on pages that do not need them.
- Prefer server components; keep client components to the interactive part (a grid, a dialog), not the whole page.
- Long lists: server-side paging or filters before virtualisation.
- `touch-action: manipulation` on interactive controls (removes double-tap delay).

---

## 10. Accessibility (WCAG 2.2 AA)

- Text contrast ≥ 4.5:1 (≥ 3:1 for 18 px+ bold / 24 px+); UI boundaries and icons that convey meaning ≥ 3:1. Use the `-strong` rule (§3.2).
- Visible focus on everything, and the focus indicator itself must reach **3:1** against what is around it. Today's global ring (`ring-3 ring-ring/50`) is only 2.14:1 on white (2.5:1 on navy and in dark), so Phase 3 makes it **solid: `ring-2 ring-ring ring-offset-2 ring-offset-background`** (`#2563eb` on white is 5.17:1; dark `#60a5fa` on `#1e293b` passes too). On the navy sidebar use `ring-offset-sidebar`. Never remove it. *(Corrected 26/11/2026 after the Phase 2 audit, finding SH-09.)*
- Keyboard: tab order follows visual order; every dialog traps focus and returns it; grids support Enter/arrow movement as specified per page.
- Labels on every input (`Label`/`Field`), `aria-describedby` for help and errors, `role="alert"` for submit errors.
- Never colour alone: badges have words, chart series have labels, changed cells have an icon or text too.
- Target size ≥ 24 × 24 CSS px everywhere (WCAG 2.5.8), and the 44 px rule on touch (§6.1).
- `lang="en"` on `<html>` (present). Page `<title>` per page (template `%s · Prime School Hub`, present).
- Respect browser zoom up to 200% without loss of function; never disable zoom.

---

## 11. Words, dates, numbers

- Keep every **label users already know** (button names, column headers, status words, feature names). A redesign changes layout, not vocabulary, unless a page file says otherwise and you approve it.
- Dates **DD/MM/YYYY**; times **24-hour Kigali time**; ranges "12/01/2027 – 05/04/2027".
- Money: **RWF** with thousands separators, no decimals ("RWF 12,500"). SMS counts as whole numbers.
- Plain, short English. Sentence case for headings and buttons. Say what happened and what to do.

---

## 12. Print and downloads

- **Report cards, permission slips, rosters, discipline reports and every "Download PDF" are generated on the server by PDFKit** (`lib/pdf/*`). CSS, Tailwind and these tokens do not affect them. **This redesign does not modify `lib/pdf/*` or `lib/excel/*`.** Their look is protected by not touching them, and Phase 5 verifies them by downloading each and checking the bytes, page count and text.
- On-screen pages that people print with the browser (results, rosters on screen) get a **`@media print` block in `globals.css`** (`print:` variants in components):
  - hide header, sidebar, toasts, buttons, filters, dialogs (`print:hidden`);
  - white background, black text, no shadows, 1 px solid borders;
  - tables at full width with no scroll container; `thead { display: table-header-group }` so the header repeats; `tr { break-inside: avoid }`;
  - show the school name and logo once at the top, and the print date;
  - A4 portrait by default (`@page { size: A4; margin: 12mm }`); wide grids `landscape` via a page class.
- Screen-only changes (colours, spacing, card views) must be inside media queries or `print:` overrides so a printed page never shows mobile cards instead of a table.

---

## 13. Anti-patterns (do not do these)

- New colours, gradients or a new font. Amber or orange primary buttons.
- Hover lift / `translateY` on cards; large shadows; glassmorphism; `backdrop-blur`.
- Hiding important data on mobile (Parent 1 phone, status) instead of re-laying it out.
- Placeholder-only labels; `type="date"` fields; 12 px body text.
- Colour-only status; a dot without a word.
- A second primary button competing on the same screen.
- Raw error messages, stack traces or Prisma text shown to users.
- A "403 / no access" page. Unauthorized stays 404.
- Changing server actions, queries, validation, roles or anything in `prisma/` as part of "UI work".

---

## 14. Pre-delivery checklist (per page)

- [ ] Works at **360 px**: no horizontal page scroll, primary action reachable, nothing hidden that desktop shows.
- [ ] Works at **1280 px**: denser layout, same workflow.
- [ ] All touch targets ≥ 44 px on touch; 8 px apart.
- [ ] Contrast checked (`node scripts/check-contrast.mjs` if tokens changed); no colour-only meaning.
- [ ] Keyboard: tab through the page; focus visible; dialogs trap and return focus; Esc closes.
- [ ] Empty, loading, error and not-found states present.
- [ ] Pending and saved states visible for every save.
- [ ] Labels, dates (DD/MM/YYYY), Kigali time and RWF formatting unchanged.
- [ ] Browser print preview of the page is clean (no nav, no cards-instead-of-table).
- [ ] `npm run lint`, `npx tsc --noEmit`, `npm run build` pass.

---

## Adopted decisions

Approved by the product owner on 26/11/2026. Each changes what users see.

| # | Decision | Where it is specified | Built in |
| --- | --- | --- | --- |
| D1 | Form-field borders `--input: #8391a7` (light, 3.19:1) and `#64748b` (dark, 3.07:1). Card and divider borders unchanged. Both pairs added to `scripts/check-contrast.mjs`. | §6.2 | Phase 3 (shared components) |
| D2 | Permission "Leaves" / "Back by": shared DD/MM/YYYY date field + 24-hour time + quick chips, replacing `datetime-local`. The hidden `departsAt` / `returnsBy` values posted to the server are exactly as today. | `pages/permissions.md` | Phase 4, Permissions |
| D3 | Login background: a smaller copy (about 60 KB) for narrow screens; overlay kept; the form usable before the photo loads. Set-password and change-password stay plain. | `pages/auth.md` | Phase 4, Login |

---

## What the generator suggested and why it was not taken

| Suggested | Decision | Reason |
| --- | --- | --- |
| Style: Data-Dense Dashboard | **Kept**, softened | Fits operational school work; softened (bigger targets, fewer columns on phones) for non-technical users on phones. |
| Primary `#1E40AF`, secondary `#3B82F6`, accent/CTA amber `#D97706`, foreground `#1E3A8A`, border `#DBEAFE` | **Not taken** | Would change the brand. Existing blue-600 / navy / slate palette matches the logo and already passes AA. Amber stays a warning colour, so it cannot also be the main button. |
| Fira Code + Fira Sans (Google Fonts) | **Not taken** | Brand uses Geist; a new web font costs data and time on slow connections. |
| Shadows `md`/`lg` on cards, hover `translateY(-2px)` | **Not taken** | Heavy on low-end GPUs; reads as decorative; existing UI is flat. |
| Modal radius 16 px, `backdrop-filter: blur(4px)` | **Not taken** | Blur is costly on low-end phones; radius kept on the existing scale. |
| Phosphor icons | **Not taken** | The app already uses lucide-react throughout. |
| 4/8 px spacing, 44 px targets, 150–300 ms motion, reduced motion, skeletons, mobile card tables, `inputmode`, toast 3–5 s, AA contrast | **Kept** | Folded into §5–§10. |
