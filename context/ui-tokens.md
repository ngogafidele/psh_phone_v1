# UI Tokens

Core design tokens are declared in `app/globals.css` under `:root` (light, every school page) and `.dark` (the System Monitor's `/system` pages — see Dark Mode below), then mapped into Tailwind utilities through `@theme inline`. Palette is Tailwind's slate ramp plus blue-600 as primary; every token below is tagged in the source with which spec value it implements, so re-theming happens in this one file.

## Palette (light — `:root`)

| Purpose | Token | Value |
| --- | --- | --- |
| Page background | `--background` | `#f8fafc` |
| Text | `--foreground` | `#0f172a` |
| Surface | `--card` / `--popover` | `#ffffff` |
| Primary blue | `--primary` | `#2563eb` |
| Primary hover | `--primary-hover` | `#1d4ed8` |
| Primary soft (tint) | `--primary-soft` | `#eff6ff` |
| Deep navy | `--navy` | `#0f172a` |
| Secondary navy | `--navy-soft` | `#1e293b` |
| Secondary / muted / accent surface | `--secondary`, `--muted`, `--accent` | `#f1f5f9` |
| Muted text | `--muted-foreground` | `#64748b` |
| Border (cards, dividers) | `--border` | `#e2e8f0` |
| Form-field edge | `--input` | `#8391a7` (3.19:1 on white; dark `#64748b`). Decision D1, 2026-11-26: a control's edge must reach 3:1 |
| Focus ring | `--ring` | `#2563eb` (primary — unmistakable focus) |
| Success | `--success` / `--success-strong` / `--success-soft` | `#16a34a` / `#15803d` / `#f0fdf4` |
| Warning | `--warning` / `--warning-strong` / `--warning-soft` | `#d97706` / `#b45309` / `#fffbeb` |
| Danger | `--danger` / `--danger-strong` / `--danger-soft` | `#dc2626` / `#b91c1c` / `#fef2f2` |
| Info | `--info` / `--info-strong` / `--info-soft` | `#0891b2` / `#0e7490` / `#ecfeff` |
| shadcn destructive slot (mirrors danger) | `--destructive` | `#dc2626` |

**Two shades per semantic status color, and why:** the spec's mid-tone (`--success`, `--warning`, `--danger`, `--info`) is an *indicator* color — fills, bars, dots, chart series, glyphs on white — where WCAG only asks for 3:1 contrast. White text on `#16a34a` is only 3.3:1, not enough for text. So each semantic has three variants:

- `--x` (exact spec value): graphics only — fills, bars, dots, chart series.
- `--x-strong` (one step darker): any text, and any solid fill carrying white text. Clears 4.5:1 on white, on the page background, and on its own soft tint.
- `--x-soft`: tint for badge/callout backgrounds.

Use the `-strong` variant for status **text**, not the base token — this is a common mistake to watch for in review.

Prefer token utilities such as `bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, and the semantic soft/strong variants over raw colors. `scripts/check-contrast.mjs` exists specifically to catch contrast regressions in this palette — run it if you add or change a status color.

## Layout And Typography

- Radius base: `--radius: 0.5rem`; institutional, restrained corners. Derived scale: `--radius-sm` (0.6×) through `--radius-4xl` (2.6×) — use the scale, don't hardcode a new radius value.
- Body font: Geist sans via `--font-geist-sans` (project font variables → `--font-sans`); `--font-mono` is Geist mono; `--font-heading` also maps to Geist sans (no separate display face).
- Headings (`h1`–`h4`): `font-semibold tracking-tight text-foreground`, applied globally in `app/globals.css`'s `@layer base` — don't override this per-component without reason.
- Sidebar: deep navy surface (`--sidebar: #0f172a`) with light text (`--sidebar-foreground: #cbd5e1`) and a blue active/primary state (`--sidebar-primary: #2563eb`).
- Cards: white surface, subtle `--border`, and restrained shadow where the existing screen uses one — avoid heavy drop shadows, they read as inconsistent with the rest of the shell.

## Charts

Use `--chart-1` through `--chart-5` for report series: `#2563eb` (blue, primary), `#0891b2` (cyan/info), `#7c3aed` (violet), `#d97706` (amber/warning), `#16a34a` (green/success) — the sequence deliberately leads with the primary family and only widens when a series needs separating, not a rainbow by default. Keep new chart series inside this 5-color sequence rather than introducing an unrelated hue, and only add a 6th if the existing five are genuinely ambiguous for the data being shown.

## Accessibility

- The global stylesheet gives every focused element a solid 2 px `--ring` outline with a 2 px gap (`:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px }`); components that draw their own ring use `focus-visible:ring-2 focus-visible:ring-ring` at full strength. The old `ring-ring/50` halo was 2.14:1 on white, under the 3:1 a focus indicator needs (UI redesign, 2026-11-26) applied to every element — keep this when adding new interactive components, including ones that render as an `<a>` via the base-ui `render` prop.
- Semantic text colors use the `-strong` variant when placed on white or tinted surfaces to maintain 4.5:1 contrast; maintain that pattern (base = graphics, strong = text) when adding new tokens or statuses.
- `* { @apply border-border outline-ring/50; }` is set globally — new components inherit a sane default border/outline color without needing to specify one.

## Dark Mode (System Monitor pages only)

`.dark` overrides exist for every token above (e.g. `--background: #0f172a`, `--primary: #60a5fa`, `--border: #334155` so dividers show on a `#1e293b` card, chart colors shift to lighter tints). They are in use on `/system` and nowhere else: the same block also matches `:root:has([data-theme="monitor-dark"])`, an attribute on the System Monitor layout's wrapper, and the `dark` custom variant matches it too. Applying the tokens at the document root rather than on the wrapper is deliberate — Base UI portals dialogs and menus to `<body>`, outside any wrapper. School pages stay light and there is no theme toggle. `scripts/check-contrast.mjs` checks the dark set as well; it finds the block by its `.dark {` line, so keep that selector last in the list.
