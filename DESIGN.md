---
name: Prime School Hub
description: The operational register of a Rwandan school, calm, exact and accountable.
colors:
  register-blue: "#2563eb"
  register-blue-deep: "#1d4ed8"
  register-blue-wash: "#eff6ff"
  ledger-navy: "#0f172a"
  ledger-navy-soft: "#1e293b"
  page-slate: "#f8fafc"
  sheet-white: "#ffffff"
  quiet-slate: "#f1f5f9"
  pencil-grey: "#64748b"
  rule-line: "#e2e8f0"
  rail-text: "#cbd5e1"
  success: "#16a34a"
  success-strong: "#15803d"
  success-soft: "#f0fdf4"
  warning: "#d97706"
  warning-strong: "#b45309"
  warning-soft: "#fffbeb"
  danger: "#dc2626"
  danger-strong: "#b91c1c"
  danger-soft: "#fef2f2"
  info: "#0891b2"
  info-strong: "#0e7490"
  info-soft: "#ecfeff"
  chart-violet: "#7c3aed"
typography:
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "2rem"
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: "1.375"
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: "1rem"
    letterSpacing: "0.025em"
  figure:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "2rem"
    letterSpacing: "-0.025em"
    fontFeature: "tnum"
  mono:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
rounded:
  sm: "4.8px"
  md: "6.4px"
  lg: "8px"
  xl: "11.2px"
  pill: "20.8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.register-blue}"
    textColor: "{colors.sheet-white}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  button-outline:
    backgroundColor: "{colors.page-slate}"
    textColor: "{colors.ledger-navy}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  button-outline-hover:
    backgroundColor: "{colors.quiet-slate}"
  button-destructive:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  input:
    backgroundColor: "transparent"
    textColor: "{colors.ledger-navy}"
    rounded: "{rounded.lg}"
    padding: "4px 10px"
    height: "32px"
  card:
    backgroundColor: "{colors.sheet-white}"
    textColor: "{colors.ledger-navy}"
    rounded: "{rounded.xl}"
    padding: "16px"
  badge-status:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success-strong}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
    height: "20px"
  sidebar:
    backgroundColor: "{colors.ledger-navy}"
    textColor: "{colors.rail-text}"
    width: "256px"
  sidebar-item-active:
    backgroundColor: "{colors.ledger-navy-soft}"
    textColor: "{colors.page-slate}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
---

# Design System: Prime School Hub

## Overview

**Creative North Star: "The School Register"**

Prime School Hub should read like a school's official register, well kept: ruled, orderly and accountable, with every entry legible at a glance and nothing on the page that is not a record, a control or a label. The register is the authority in a Rwandan school. It is what the head teacher signs, what an inspector asks to see and what a parent is shown. Its look comes from that duty, not from fashion.

The world is light and paper-like. Pale slate pages hold white sheets (cards and tables) divided by thin grey rules. One ink, Register Blue, marks what can be acted on, and the Ledger Navy rail binds the workspace on the left. Density is that of a working office book: compact tables, small firm controls and figures set in tabular numerals so columns line up. Colour carries meaning (status and actions), never decoration. The System Monitor's estate pages are the one exception: they turn the same register dark, so the person running every school always knows they are outside any one of them.

The system rejects two drifts: **playful consumer apps** (bubbly rounded cards, bright gradients, emoji, illustration-heavy screens) and **glossy SaaS dashboards** (oversized hero metrics, glassy cards, gradient accents, decorative charts). Either one would undermine the sense that these are official, auditable records.

**Key Characteristics:**
- Light slate pages with white sheets and thin ruled borders; dark only on the System Monitor's pages.
- One accent ink (Register Blue) for actions, links, focus and the current place.
- A Ledger Navy side rail that binds every feature workspace.
- Compact, table-first density with tabular figures.
- Status is always shown as a tint plus a word, never colour alone.
- Restrained corners and flat surfaces; depth only where something floats.

## Colors

One blue ink on slate paper, plus a strict four-colour status vocabulary that always comes as a set of three shades.

### Primary
- **Register Blue** (#2563eb): the ink of action. It covers primary buttons, links, focus rings, the current-page marker in navigation, and the first chart series. A screen has one or two places that wear it, never a field of it.
- **Register Blue Deep** (#1d4ed8): the pressed or hovered ink, and Register Blue text where extra contrast is needed.
- **Register Blue Wash** (#eff6ff): the faint blue tint behind a primary icon chip or a selected row.

### Neutral
- **Ledger Navy** (#0f172a): all body text and headings, and the side rail's surface. It is the binding of the book.
- **Ledger Navy Soft** (#1e293b): the active item and hover surface inside the rail, and the rail's dividers.
- **Page Slate** (#f8fafc): the page background, the paper the sheets lie on.
- **Sheet White** (#ffffff): cards, tables, dialogs, menus and the top header.
- **Quiet Slate** (#f1f5f9): secondary buttons, muted surfaces, row hover, table footers and progress-bar tracks.
- **Pencil Grey** (#64748b): descriptions, hints, captions, the "/ 40" after a score and empty-state copy.
- **Rule Line** (#e2e8f0): every border, divider and input stroke.
- **Rail Text** (#cbd5e1): unselected labels on the navy rail.

### Status (Success, Warning, Danger, Info)
Each status has three shades with fixed jobs:
- **Base** (Success #16a34a, Warning #d97706, Danger #dc2626, Info #0891b2) is for graphics only: bars, dots, chart series and glyphs on white.
- **Strong** (#15803d, #b45309, #b91c1c, #0e7490) is for any text, and any solid fill that carries white text.
- **Soft** (#f0fdf4, #fffbeb, #fef2f2, #ecfeff) is the tint behind a badge, callout or icon chip.

Charts use a fixed five-colour order: Register Blue, Info, **Chart Violet** (#7c3aed), Warning, Success. A chart starts with blue and widens only when a series needs separating.

### Feature accents
Each feature has a recognisable hue, used only as a 4px bar on top of its dashboard card, its icon chip (`-50` tint, `-700` glyph) and its sidebar marker: Students blue, Staff violet, Discipline red, Messaging teal, Permissions amber, Studies indigo, Attendance green, Reports cyan. These are signposts, not themes. A feature's pages do not take on its hue.

### Monitor dark
On `/system` the same roles flip: page #0f172a, sheets #1e293b, Register Blue lightens to #60a5fa (with navy text on it), borders lighten to #334155 so dividers stay visible inside cards, and each status base and strong shade lightens one step. School pages never go dark, and there is no theme switch.

### Named Rules
**The One Ink Rule.** Register Blue marks what can be acted on or where you are. It is never used as decoration, background wash or a heading colour.

**The Strong-for-Words Rule.** Status text always uses the `-strong` shade. The base shade is for graphics only (white on #16a34a is 3.3:1). Run `scripts/check-contrast.mjs` after touching any status colour.

**The Tint-Plus-Word Rule.** A status is never colour alone. A badge carries a tint and a label, and a bar always has its figure stated beside it.

## Typography

**Body Font:** Geist (with ui-sans-serif, system-ui)
**Label/Mono Font:** Geist Mono, used only where characters must be told apart

**Character:** A single sans-serif family does all the work, like the one pen a register is kept in. Hierarchy comes from weight (400, 500, 600) and size, never from a second display face. Headings are set slightly tight (-0.025em) so they read firm rather than loud.

### Hierarchy
- **Headline** (600, 1.5rem / 2rem, -0.025em): page titles in `PageHeader`, one per page. Below it, a Pencil Grey description of at most `max-w-2xl`.
- **Title** (600, 1rem, -0.025em): card and section titles, feature-card names, and dialog titles. Card headers may drop to weight 500.
- **Body** (400, 0.875rem / 1.25rem): everything operational, including table cells, form text and descriptions. Inputs render at 1rem on phones and 0.875rem from `md` up, so iOS does not zoom.
- **Label** (500, 0.75rem, 0.025em, uppercase only for rail section headers such as "FEATURES" and "SCHOOL"): badges, hints and small metadata.
- **Figure** (600, 1.5rem, tabular numerals): stat-card values and scores. Every number that sits in a column or is compared uses `tabular-nums`.

### Named Rules
**The One Pen Rule.** Geist only. Do not add a display face, a serif or a script for emphasis. Emphasis is weight.

**The Aligned Figures Rule.** Points, marks, counts, money and percentages are always set in tabular numerals, so a column of figures reads like a ledger column.

## Layout

- **Shell:** a sticky white header 64px high with a bottom rule. Below it, feature pages have the 256px Ledger Navy rail on the left (from `lg`, 1024px) and content beside it. The whole shell is capped at 96rem and centred. The school dashboard has no rail, because its feature cards are the navigation.
- **Page body:** `main` is padded 16px on phones, 24px from `sm` and 32px from `lg`, with 32px top and bottom. Sections stack with a 24px gap (32px on overview pages).
- **Grids:** stat cards run one column on phones, two from `sm` and four from `lg`, with a 16px gap. Feature cards and class cards use the same grid.
- **Mobile:** below `lg` the rail becomes a 288px slide-over sheet opened from a menu button in the header. Page headers stack the title above the actions. Dense tables scroll horizontally inside their own container. The page itself never scrolls sideways.
- **Rhythm:** a 4px base grid. Steps used are 4, 8, 12, 16, 24 and 32px. Cards are padded 16px (12px for small cards).

### Named Rules
**The Context Rule.** Term-scoped numbers (discipline points, attendance, marks) always appear with the academic year and term visible: the header badge on wide screens, and the page itself when it lets you switch terms.

## Elevation & Depth

Flat by default, with a light hand allowed. Sheets sit on the page separated by a hairline ring (1px of Ledger Navy at 10% opacity) or a Rule Line border, not by shadow. Cards **may** carry a very soft ambient shadow when it helps a sheet read as lifted off the page. That shadow is never heavier than `shadow-sm` and never coloured. Today's cards carry none. Shadows of real weight belong only to things that float above the page.

### Shadow Vocabulary
- **Card, optional** (`box-shadow: 0 1px 2px 0 rgb(15 23 42 / 0.05)`): at most this, on a card that benefits from lift. Permitted, not yet used.
- **Raised tab** (`shadow-sm`: `0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)`): the selected segment of a tab list.
- **Floating menu** (`shadow-md`: `0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`): select lists and dropdown menus, together with the 10% ring.
- **Overlay** (`shadow-lg`: `0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`): sheets (the mobile rail), sub-menus and toasts.

### Named Rules
**The Hairline-First Rule.** Separate with a 1px rule before reaching for a shadow. A shadow on a card is a soft lift, not a floating card.

## Shapes

Restrained, institutional corners from a single 8px base (`--radius: 0.5rem`) scaled by fixed ratios. Controls (buttons, inputs, rail items, icon chips) use 8px. Small buttons use 6.4px and the extra-small size 4.8px. Cards, feature cards and dialogs use about 11px. Badges are fully rounded pills. The only lines are hairlines: 1px borders and rings, plus the 4px feature bar flush across the top of a dashboard card. There is no clipping, angled geometry or decorative shape. Photos and logos sit in rounded-square tiles, and logos are never cropped to a circle.

## Components

**Firm and clear.** Controls are small and plain, but their states are unmistakable: a focus ring nobody can miss, danger that reads as danger, and disabled that is clearly inert. Many actions here change auditable records, and a misclick has a cost.

### Buttons
- **Shape:** gently rounded (8px), 32px high, 10px side padding, 14px medium text, 6px gap to a 16px icon. `sm` is 28px and `xs` 24px. Icon-only buttons are square at the same heights.
- **Primary:** Register Blue fill with white text, used once per region for the main action (Record Violation, Add Student, Save).
- **Hover / Focus:** the primary fill drops to 80% opacity on hover, and a press nudges the button 1px down. Focus shows a 3px Register Blue ring at 50% plus a blue border on every variant.
- **Outline:** Page Slate fill, Rule Line border and navy text, turning Quiet Slate on hover. Used for secondary actions such as Download, Filters and Cancel.
- **Secondary / Ghost:** a Quiet Slate fill, or no fill until hover. Used for tertiary and in-row actions.
- **Destructive:** a soft danger tint (Danger at 10%) with Danger text, never a solid red slab. Used for Delete, Undo for class, End assignment and Switch off. It is always behind a confirmation.
- **Disabled:** 50% opacity, with no pointer events.
- **Navigation buttons** render as links through the `render` prop (`nativeButton={false}`), never as a link nested inside a button.

### Badges (status chips)
- **Style:** a 20px-high pill with 8px side padding and 12px medium text. A status badge is its soft tint plus its strong text (for example Success Soft behind Success Strong). Outline badges (Rule Line border, navy text) carry context such as the year and term in the header.
- **State:** a badge always contains a word ("Delivered", "Out", "Overdue", "Returned"). A 12px icon may come before it.

### Cards / Containers
- **Corner Style:** about 11px.
- **Background:** Sheet White on Page Slate.
- **Shadow Strategy:** a hairline ring (Ledger Navy at 10%). An optional soft card shadow is allowed (see Elevation).
- **Border:** the ring replaces a border. Footers carry a top Rule Line on Quiet Slate at 50%.
- **Internal Padding:** 16px, or 12px for small cards, with a 16px gap between header, content and footer.

### Stat Card (signature)
A figure card: the label (14px, medium, Pencil Grey) above a 24px semibold tabular value, an optional hint below it, and a 36px rounded icon chip on the right in its tone (soft tint plus strong glyph). Values are computed on the server and the card does no arithmetic. Stat cards come in a row of four on wide screens.

### Feature Card (signature)
The dashboard's navigation: a white card with a 4px feature-coloured bar flush across its top, a 40px tinted icon chip, the feature name and a one-line description, and an optional statistic set off by a top rule. On hover the ring thickens to Register Blue at 40% and the arrow slides 2px right.

### Points Badge and Bar (signature)
A discipline score is always shown as "**31** / 40": the figure is semibold and tabular, and the "/ 40" is Pencil Grey. The figure is coloured by band (90% and above Success Strong, 75% and above Ledger Navy, 50% and above Warning Strong, below that Danger Strong). The optional 6px bar on a Quiet Slate track uses the base shades and is decorative, since the figure is always stated.

### Inputs / Fields
- **Style:** 32px high, transparent fill, a 1px Rule Line stroke, 8px corners and 10px side padding. Placeholder text is Pencil Grey. Every field has a visible label, never a placeholder-only label. Dates are typed DD/MM/YYYY with a calendar button beside them.
- **Focus:** the border turns Register Blue, with a 3px ring at 50%.
- **Error / Disabled:** the border turns Danger, with a 3px Danger ring at 20% and a plain-language message under the field. Disabled is 50% opacity on a faint Rule Line fill.

### Tables
Full-width, 14px text, and 40px header rows with medium navy labels. Cells are padded 8px, with rows divided by Rule Lines and Quiet Slate at 50% on hover. Each table scrolls horizontally inside its own container. Every table has a real empty state (`EmptyState`) and a skeleton (`TableSkeleton`).

### Navigation
- **Rail:** Ledger Navy, 256px. At the top are the school logo tile (36px) with the school's name and its classification in Rail Text. Items are 14px medium with a 16px icon, 8px by 12px padding and 8px corners. Unselected items are Rail Text, turning Ledger Navy Soft with near-white text on hover. The active item is Ledger Navy Soft with near-white text and `aria-current="page"`. Section labels are 12px uppercase Rail Text at 60%. The signed-in person and Sign out sit at the bottom above a rule.
- **Header:** Sheet White, 64px, with a bottom rule. It holds the school logo and name, the student search on student pages, the year and term badge (from `md`), and the account menu. A System Monitor also gets "All schools" on the left.
- **Mobile:** a menu button in the header opens the rail as a 288px left sheet that closes on navigation.

## Do's and Don'ts

### Do:
- **Do** take every colour from the tokens in `app/globals.css` (`bg-card`, `text-muted-foreground`, `border-border`, `bg-success-soft text-success-strong`). Re-theming happens in that one file.
- **Do** use the `-strong` shade for status text and the base shade only for bars, dots and chart series.
- **Do** pair every status colour with a word, and every bar with its figure.
- **Do** set compared numbers in tabular numerals, and show a score against its maximum ("31 / 40").
- **Do** keep the 3px Register Blue focus ring on every interactive element, including links rendered as buttons and rail items.
- **Do** reuse `PageHeader`, `StatCard`, `EmptyState`, `TableSkeleton`, `DownloadMenu` and the `components/ui` primitives before making anything new.
- **Do** keep controls at their compact heights (32px default) on desktop, and make sure gate-side actions stay reachable with a thumb on phones.
- **Do** keep the System Monitor's pages dark and every school page light.

### Don't:
- **Don't** drift toward playful consumer apps: no bubbly rounded cards, bright gradients, emoji or illustration-heavy screens.
- **Don't** drift toward glossy SaaS dashboards: no oversized hero metrics, glassy or blurred cards, gradient accents or decorative charts.
- **Don't** use Register Blue as decoration, for heading colours or as a large background wash.
- **Don't** invent a raw hex for a meaning a status token already covers, or add a sixth chart colour without need.
- **Don't** give a card more than a soft `shadow-sm`-level lift. Heavier shadows are for menus, sheets and toasts only.
- **Don't** add a second typeface.
- **Don't** make destructive actions solid red slabs. Use the soft danger tint, behind a confirmation.
- **Don't** let a feature's accent hue spread beyond its card bar, icon chip and rail marker.
- **Don't** add a theme toggle, or dark styling on school pages.
