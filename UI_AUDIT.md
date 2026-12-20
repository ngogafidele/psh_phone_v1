# Prime School Hub — UI audit (Phase 2)

Audited 26/11/2026 on branch `ui-redesign` against `design-system/MASTER.md`
and the page files in `design-system/pages/`. No code was changed.

## How to read this

- **Severity.** **High**: blocks or seriously slows a core task at 360 px, fails WCAG AA on core content, hides important data on phones, risks a wrong or costly action, or a save gives no feedback. **Medium**: noticeable friction or inconsistency, a missing empty/loading/error state, small touch targets on frequent controls. **Low**: polish.
- **Effort.** **S** under an hour, one file. **M** up to half a day, a few files. **L** a day or more, or waits for a new shared component (named in the Fix column).
- **IDs** are stable; Phase 4 commits and `UI_CHANGES.md` will cite them.
- **Method.** Six reviewers read the code module by module; every High finding was then re-checked against the source by hand, and contrast ratios were computed from the hex values in `app/globals.css`. One High was downgraded on checking (SM-04). This is a **static review**: layout at 360 px is judged from the Tailwind classes. Items that need a real phone are listed in section 14 and will be checked during Phase 4.

## 1. Summary

| Area | High | Medium | Low | Total |
| --- | --: | --: | --: | --: |
| Shared shell and components (Phase 3) | 6 | 21 | 5 | 32 |
| Studies: marks entry, results, remarks | 9 | 24 | 21 | 54 |
| Students and student profile | 7 | 27 | 16 | 50 |
| Discipline | 3 | 18 | 12 | 33 |
| Permissions | 3 | 8 | 6 | 17 |
| Dashboard | 2 | 5 | 5 | 12 |
| Messaging and SMS wallet | 4 | 16 | 5 | 25 |
| Staff | 3 | 7 | 5 | 15 |
| System Monitor, Settings, Deleted | 3 | 16 | 15 | 34 |
| Login, set-password, change-password | 0 | 7 | 6 | 13 |
| **Total** | **40** | **149** | **96** | **285** |

### The ten problems that matter most

1. **Typed marks can be lost** (SD-16, SD-17, SD-45). A dropped connection during Save sends the page to the error screen and the grid is gone; tapping a term, breadcrumb or the sidebar with unsaved marks leaves without asking. Same on the Remarks page.
2. **Phones lose data that desktops show** (SH-06, SL-01, SF-01, PM-01, MS-21). Tables hide columns below tablet width, including **Parent 1 phone**; the rest scroll sideways, so actions such as **Mark returned**, **Approve** and **Restore** sit off-screen.
3. **Long dialogs can't be completed on a phone** (SH-01, PM-13). Most dialogs have no height limit, so with the keyboard open the top or the submit button can't be reached. The Grant permission dialog is the worst case.
4. **Form fields are nearly invisible** (SH-04, decision D1). Field borders are 1.23:1 against white; 300 empty mark cells look like blank paper in sunlight.
5. **The mark sheet does not keep the student's name in view** (SD-18, SD-19, SD-44). At 360 px only about one test column fits, and scrolling sideways hides the name, so marks or remarks can go to the wrong student.
6. **No feedback while pages load** (SH-03). 14 pages that read the database have no loading skeleton; on 3G a tap appears to do nothing for seconds.
7. **Sending SMS doesn't show the balance after sending** (MS-10, MS-11). On phones the cost summary is far below the recipient list, and "Left in the wallet" shows today's balance, which reads like the balance after.
8. **Discipline recording takes 5 taps and a page load** (DI-05, DI-23). Class rosters have no Record button per student, and the record dialog shows the student only in small grey text.
9. **Irreversible actions with one tap** (SF-10, SF-11, SD-21, DI-18). Ending a teaching post, approving or rejecting leave, discarding a mark sheet and retiring a violation happen without confirmation.
10. **The header breaks at 360 px** (SH-02, DB-01). Fixed widths add up to about 362 px, so the school name disappears and the header overflows.

### Decisions (all approved 26/11/2026, including SH-27's `cache()` in `lib/authz.ts`)

| # | Question | Recommendation (approved) |
| --- | --- | --- |
| Q1 | Should the **class roster's "places filled"** hide while a search is active (CR-01)? Showing both counts needs a server change. | Hide it while filtering and say "3 match"; no server change. |
| Q2 | Stop showing **"Coming soon"** for Discipline, Academic performance and Permissions on the student profile (SP-04); they are built. | Link to the built features the user can open. |
| Q3 | Add a **reason field** to leave decisions (SF-11)? The server already accepts `decisionNote`; the UI never sends one. | Yes; optional. |
| Q4 | Show the **school's SMS balance** in the Retry dialog on the delivery report (MS-23)? It needs one extra read on that page (`getWallet`, already used elsewhere). | Yes; it's a read, not a logic change. |
| Q5 | **Sentence case** for buttons that are Title Case today ("Add Subject", "Create Class", "Students List") (SD-08, ST-06)? MASTER keeps known labels unless you approve. | Approve; the words stay the same, only capitals change. |

## 2. Shared shell and components (fixed once, in Phase 3)

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SH-01 | `ui/dialog.tsx` | Dialogs are a centred box with no max height; 40 of 52 add nothing, so with the keyboard open the top or the submit button is unreachable. The 12 that scroll use `85vh` and the footer scrolls away. | mobile | High | M | dialog.tsx:56; grant-permission-dialog.tsx:72; enroll-student-dialog.tsx:110 | Bottom sheet below `sm`: `max-h-[90dvh]`, scrolling body, sticky footer, built into the primitive (§6.7). |
| SH-02 | School header | At 360 px fixed widths total about 362 px (menu, logo, search `w-36`, account menu, gaps); the school name gets 0 px. "All schools" for monitors adds about 100 px. | mobile | High | M | school-header.tsx:63-111; student-search.tsx:213 | Search becomes an icon that opens a full-width field; "All schools" becomes an icon with a label (§6.10). |
| SH-03 | Route loading | 14 data pages have no `loading.tsx` and no `<Suspense>` anywhere (list in section 12). | states | High | M | `find app -name loading.tsx` = 12 | A skeleton per page matching its layout; for pages that must 404 first, `<Suspense>` after the check (§9). |
| SH-04 | Field borders | `--input` `#e2e8f0` is 1.23:1 on white (dark `#334155` 1.41:1 on card). Outline buttons use `--border` (also 1.23:1). | contrast | High | S | globals.css:125, 210 | Decision D1: `#8391a7` / `#64748b`; outline buttons take `--input`; add both pairs to check-contrast (§6.2). |
| SH-05 | Button and Badge variants | Destructive text on its 10% tint is 4.14:1; white on primary hover (`primary/80`) is 3.62:1. | contrast | High | S | button.tsx:10, 18; badge.tsx:15 | Destructive = `bg-danger-soft text-danger-strong`; hover = `bg-primary-hover` (§3.2, §6.1). |
| SH-06 | `ui/table.tsx` | No card view: 18 columns in 9 files are hidden on phones (Parent 1 phone, Contract…). None of 34 tables has a caption; none has a sticky header. Every cell is `whitespace-nowrap`. | tables | High | L | table.tsx:6-19, 72, 85 | New `ResponsiveTable` with per-column card roles, `aria-label`, sticky header (§6.3). |
| SH-07 | Touch sizes | Button default 32 px, `sm` 28, `icon-sm` 28; Input and Select 32; NativeSelect 36; dialog and sheet close 28. `pointer-coarse:` is used once. | touch | Medium | M | button.tsx:22-32; input.tsx:11; native-select.tsx:26; dialog.tsx:69 | `pointer-coarse:min-h-11`, icon `size-11`; desktop `h-9` (§6.1, §6.2). |
| SH-08 | Hand-built row links | Six 28 px chevron links, the call link and a 24 px "Clear search" sit on frequent phone actions. | touch | Medium | S | staff-table.tsx:210; student-table.tsx:269; student-search.tsx:257 | 44 px, or make the whole card the target (§6.3). |
| SH-09 | Focus ring | Global `ring-ring/50` is 2.14:1 on white; 2.5:1 on navy and in dark. A focus indicator needs 3:1. | a11y | Medium | S | globals.css:272-274 | Solid `ring-2 ring-ring ring-offset-2` (MASTER §10, corrected). |
| SH-10 | Mobile nav sheet | The close X is navy-on-navy (1:1, invisible) and sits over the school name. | a11y | Medium | S | sheet.tsx:56, 63-76; school-sidebar.tsx:67 | `text-sidebar-foreground`, 44 px, `pr-12` on the sidebar header (§6.10). |
| SH-11 | Overlays | `backdrop-blur` on dialog, sheet and the system header; scrim `black/10`. | performance | Medium | S | dialog.tsx:34; sheet.tsx:31; system-header.tsx:21 | No blur, `bg-black/50`, solid header (§6.7, §9). |
| SH-12 | Root layout | No "Skip to main content" link. | a11y | Medium | S | app/layout.tsx:37-40 | Skip link first, `id="main"` on each `<main>` (§6.10). |
| SH-13 | Toaster | Top-right on phones over the header; sonner's own colours; error toasts vanish after about 4 s (0 of 29 set a duration). | consistency | Medium | S | app-toaster.tsx:15 | Bottom-centre on phones, token colours, errors stay until dismissed (§6.9). |
| SH-14 | Status badges | 10 separate tone maps in two looks; tones contradict §6.4 (e.g. Inactive muted, Graduated info, permission Out warning); 20 px tall. | consistency | Medium | L | inventory B, section 12 | One `StatusBadge`: tone map, soft fill + strong text, `h-6` (§6.4). |
| SH-15 | Callouts | The same danger callout string is pasted 39 times plus about 15 others; `ui/alert.tsx` is unused. | consistency | Medium | M | reset-password-dialog.tsx:102; profile-photo.tsx:429 | One `Callout` with a `tone` prop on the soft/strong tokens. |
| SH-16 | `PageHeader` | h1 always `text-2xl`; no slots for a back link or term chip; actions wrap as a row of 32 px buttons, primary often last. | hierarchy | Medium | M | page-header.tsx:29, 35-37 | `text-xl md:text-2xl`; back and chip slots; primary full width on phones; others in "More" (§6.6). |
| SH-17 | Breadcrumbs | The full trail on phones, starting with the school name; links about 20 px tall; 24 pages render it themselves. | mobile | Medium | S | breadcrumbs.tsx:31 | Trail from `md`; on phones one 44 px "← Parent" link, owned by `PageHeader` (§6.6). |
| SH-18 | `StatGrid` | One column at 360 px, so four stats fill a screen. | mobile | Medium | S | stat-card.tsx:47, 93 | `grid-cols-2 lg:grid-cols-4`; figure `text-2xl md:text-3xl` (§6.5). |
| SH-19 | Pending states | Buttons show a spinner but keep their label; Cancel stays active during a delete. No "…ing" label exists in the app. | states | Medium | M | confirm-action-button.tsx:95-104 | "Saving…" labels, fixed min-width, Cancel disabled while pending (§6.1). |
| SH-20 | Not found and errors | No styled `not-found.tsx` (Next's bare 404 with no way back); no root or global error page; the school error page says "Could not load this school" for any failure. | states | Medium | S | app/schools/[schoolId]/error.tsx:23 | Styled not-found (still a 404) with a link home; neutral error wording (§6.8). |
| SH-21 | `ErrorState` | Description is muted text on danger tint: 4.35:1. | contrast | Medium | S | error-state.tsx:25, 35 | `text-foreground` (§3.2). |
| SH-22 | Menus | The keyboard-highlighted item is `#f1f5f9` on white (1.10:1) with its outline hidden. | a11y | Medium | S | dropdown-menu.tsx:90, 107 | `bg-primary-soft` plus an inset ring (§10). |
| SH-23 | Sidebar | Items about 36 px on touch; active item differs by a 1.22:1 fill and has no accent edge. | consistency | Medium | S | school-sidebar.tsx:91-95 | `min-h-11`; the feature accent edge on the active item (§3.4, §6.10). |
| SH-24 | Forms | 0 `aria-required`; help and error text not linked to inputs; `DateInput` can't take `aria-describedby`. | forms | Medium | M | date-input.tsx:26-44; field.tsx:216-224 | Link help and error ids in `Field`; pass them through `DateInput` (§6.2). |
| SH-25 | Grant permission dates | Bare `datetime-local` shows the phone's date format. Same as PM-12. | forms | Medium | M | grant-permission-dialog.tsx:245, 259 | Decision D2. |
| SH-26 | Print | No `@media print`, no `@page`, no `print:` class anywhere. | print | Medium | M | globals.css | The §12 print block; `print:hidden` on the shell. |
| SH-27 | Layout data | School access is looked up twice per request (both layouts) without `cache()`. | performance | Medium | S | authz.ts:201; (workspace)/layout.tsx:27-29 | Wrap the lookup in React `cache()`; behaviour unchanged. **Touches `lib/authz.ts`: needs your OK** (rule: no auth changes). |
| SH-28 | System area | Fixed 24 px gutter at 360 px. | spacing | Low | S | system-header.tsx:22; system/(index)/page.tsx:76 | `px-4 md:px-6` (§5). |
| SH-29 | Motion | No reduced-motion handling; skeletons pulse, dialogs zoom regardless. | a11y | Low | S | skeleton.tsx:7; dialog.tsx:56 | `motion-safe:` (§7). |
| SH-30 | Tap delay | No `touch-action: manipulation`. | performance | Low | S | globals.css | Add in the base layer (§9). |
| SH-31 | Unused code | `ui/toast.tsx`, `ui/tabs.tsx`, `ui/select.tsx` unused; `ui/table.tsx` is a client component for no reason; `recharts` unused. | performance | Low | S | package.json:33 | Remove, or keep and document; drop `"use client"` from the table. |
| SH-32 | Feature accent | Messaging teal is hard-coded twice. | consistency | Low | S | compose-broadcast.tsx:411; wallet-card.tsx:42 | Read the accent from `lib/features.ts` (§3.4). |

## 3. Studies: marks entry, results, remarks (Phase 4 · 1)

### Mark sheet

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SD-16 | mark-grid | A network failure during Save throws to the school error page and every typed mark is lost (no try/catch). | states | High | S | mark-grid.tsx:103-110 | Catch; "Not saved. Your marks are still on screen. Try again." (§8). |
| SD-17 | mark-grid | Leaving by term link, breadcrumb, sidebar or a test's Delete discards unsaved marks without asking; `beforeunload` only covers full page loads. | forms | High | M | mark-grid.tsx:88-93 | Guard internal links while there are changes; ask first (marks-entry.md). |
| SD-18 | mark-grid | No sticky header row and no sticky name column; scrolling right hides whose row it is. | tables | High | M | mark-grid.tsx:135-140, 196-199 | Grid in its own scroll box; header `sticky top-0`, name `sticky left-0` (marks-entry.md Layout). |
| SD-19 | mark-grid | At 360 px about one test column fits: the name column is `min-w-48` (59% of the width) and never wraps. | mobile | High | S | mark-grid.tsx:139-142 | Name ≤ 40%, two lines; number only from `md`; narrower test columns. |
| SD-20 | mark-grid | No lasting saved state: the save bar disappears after saving; the only sign is a 4 s toast. The button never reads "Saving…". | states | High | S | mark-grid.tsx:112, 255 | Status line "Saving…" → "Saved 14:32" that stays (§8). |
| SD-21 | mark-grid | **Discard** wipes every edit in one tap, 8 px from Save. | forms | High | S | mark-grid.tsx:271-281 | Confirm "Discard 37 unsaved marks?" or move it into a menu (§6.7). |
| SD-22 | mark-grid | Only Enter / Shift+Enter; no arrows; Enter on the last student goes nowhere; no `enterKeyHint`. | a11y | Medium | S | mark-grid.tsx:123-131 | marks-entry.md "Keyboard and entry". |
| SD-23 | mark-grid | A tapped cell doesn't select its value, so typing appends ("1518"). | forms | Medium | S | mark-grid.tsx:126-129 | Select on focus. |
| SD-24 | mark-grid | Cells 32 px tall, centred, 14 px on desktop. | touch | Medium | S | mark-grid.tsx:222 | 40 px touch / 36 mouse, 16 px, right-aligned (marks-entry.md overrides). |
| SD-25 | mark-grid | Unsaved cells are a faint blue tint only (colour alone). | a11y | Medium | S | mark-grid.tsx:223 | Warning-soft plus a dot. |
| SD-26 | mark-grid | Out-of-range messages appear on every keystroke under the cell, make the row jump, name no student, and aren't linked to the input. | forms | Medium | M | mark-grid.tsx:77-82, 213 | Red cell; message list under the grid naming student and test; check on blur. |
| SD-27 | mark-grid | The sticky save bar can cover the focused cell; focus doesn't scroll it into view. | mobile | Medium | S | mark-grid.tsx:126-129, 255-258 | `scrollIntoView({block:"center"})`; bottom padding = bar height; safe area. |
| SD-28 | mark-grid | Deleting a test with unsaved marks leaves ghost edits; Save then fails and reloading loses all other marks. | forms | Medium | S | mark-grid.tsx:74, 98-101 | Drop edits for tests that no longer exist; or block Delete while it has unsaved marks. |
| SD-29 | mark-grid | Every keystroke re-renders about 300 inputs and re-parses every cell. | performance | Medium | M | mark-grid.tsx:74, 185-204 | Memoised rows; `Set` for changed keys. |
| SD-30 | Mark sheet | Read-only users get only "View only." at the end of a long description. | states | Medium | S | page.tsx:114 | Short banner naming who can edit (marks-entry.md). |
| SD-31 | Mark sheet | At 360 px breadcrumbs, title, a 4-line description, 3 buttons, term chips and banners sit above the first cell (about a screen). | hierarchy | Medium | M | page.tsx:103-143 | Compact class · subject · term line; Add test secondary; downloads in More. |
| SD-32 | mark-grid | No "scroll →" hint; computed columns look like inputs; empty cells have no "–". | tables | Low | S | mark-grid.tsx:163-180, 235-247 | §6.3 wide grids. |
| SD-33 | mark-grid | A test's edit button is 24 px. | touch | Low | S | mark-grid.tsx:151 | 44 px, or the header cell is the trigger. |
| SD-34 | mark-grid | The live region wraps the buttons, so screen readers repeat them on each keystroke. | a11y | Low | S | mark-grid.tsx:256-258 | `role="status"` on the text only. |
| SD-35 | Mark sheet | Browser print includes the shell and inputs. | print | Low | M | none | marks-entry.md Print. |
| SD-36 | Design file | The page file asked for decimal marks; the app accepts whole numbers only. | consistency | Low | S | lib/marks.ts:170 | **Done:** page file corrected; code unchanged. |
| SD-37 | assessment-dialog | Delete is a ghost red button, not the destructive style. | consistency | Low | S | assessment-dialog.tsx:205 | §6.1 destructive. |

### Studies levels, subjects and class marks

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SD-01 | Studies index | Teachers come for a class's marks, but Classes sits below every level tile group. | hierarchy | Medium | S | (index)/page.tsx:90-162 | Classes first, or a jump link. |
| SD-02 | Studies index | "Open a level to see and add its subjects" shown to people who can't add. | consistency | Low | S | (index)/page.tsx:86 | Wording by role. |
| SD-03 | Studies index | h2s are `text-lg` at every width. | hierarchy | Low | S | (index)/page.tsx:93, 131 | `text-base md:text-lg` (§4). |
| SD-04 | Level subjects | 6–7 column table with no phone layout; Status and actions off-screen. | tables | Medium | M | [level]/page.tsx:119-203 | Card view (ResponsiveTable, §6.3). |
| SD-05 | Level subjects | Edit and Switch off are unlabelled 28 px icons (Ban, RotateCcw). | touch | Medium | S | [level]/page.tsx:184-186 | 44 px, visible labels or a "⋯" menu. |
| SD-06 | Level subjects | No loading state. | states | Medium | S | no loading.tsx | Skeleton (§9). |
| SD-07 | Level subjects | "Offered" / "Switched off" use outline badges. | consistency | Low | S | [level]/page.tsx:161-166 | StatusBadge success / neutral. |
| SD-08 | Level subjects | "Add Subject" (header) vs "Add subject" (dialog). | consistency | Low | S | [level]/page.tsx:71 | See Q5. |
| SD-09 | subject-dialog | Required fields unmarked; optional ones marked. | forms | Low | S | subject-dialog.tsx:155, 184 | "*" and `aria-required`. |
| SD-10 | status toggle | "Offer again" has no pending label. | states | Low | S | subject-status-toggle.tsx:61-72 | "Offering…". |
| SD-11 | Class marks | Teacher and Tests hidden on phones; Status and the open link still scroll off. | tables | Medium | M | classes/[classId]/page.tsx:153-191 | Card per subject, whole card links to the sheet. |
| SD-12 | Class marks | Only the subject name text and a 28 px chevron are tappable. | touch | Medium | S | page.tsx:172-177, 214-220 | Whole row/card is the link. |
| SD-13 | term-links | Term chips about 32 px; "(current)" on the active chip is 3.9:1. | touch / contrast | Medium | S | term-links.tsx:34, 40 | 44 px on touch; full-opacity text (5.17:1). |
| SD-14 | Class marks, sheet, results, remarks | No loading state on any of them; results and remarks recompute from all marks. | states | Medium | M | no loading.tsx under classes/** | Skeletons (§9). |
| SD-15 | Class marks | No route to Remarks or Report cards (only via Results). | hierarchy | Low | S | page.tsx:114-126 | Add them to "More". |

### Results, remarks, report cards menu

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SD-38 | Results | Total and % are the last columns, the name isn't sticky: on phones the key figures and the name are never on screen together. | tables | High | M | results/page.tsx:150-189 | Sticky name; on phones Total and % right after the name. |
| SD-39 | Results | Why a cell is "—" is only in a tooltip (invisible on touch). | a11y | Medium | S | results/page.tsx:159, 198-203 | Visible marker or legend. |
| SD-40 | Results | Browser print clips the table and includes the shell. | print | Medium | M | none | Landscape print block for this page (report-card-print.md). |
| SD-41 | Results | Remarks, Report cards and Download are three equal buttons. | hierarchy | Low | S | results/page.tsx:93-112 | Secondary into "More". |
| SD-42 | Results, Remarks | Link buttons built with `buttonVariants` instead of `nativeButton={false}`. | consistency | Low | S | results/page.tsx:95-100 | §6.1. |
| SD-43 | Results | The same trophy icon on all three stat cards. | hierarchy | Low | S | results/page.tsx:133-145 | Distinct icons. |
| SD-44 | Remarks grid | The grid is about 800 px wide and the name column isn't sticky: typing the head teacher's comment shows no name. | tables | High | M | report-notes-grid.tsx:172-198 | Sticky name; on phones stack the two boxes under the name. |
| SD-45 | Remarks grid | Same save risks as the mark sheet: no try/catch, no lasting saved state, Discard unconfirmed, unsaved text lost on internal navigation. | forms | High | M | report-notes-grid.tsx:93-124, 247-279 | Share the mark grid's save bar and leave guard. |
| SD-46 | Remarks grid | Boxes forced to 14 px on phones (zoom on focus). | forms | Medium | S | report-notes-grid.tsx:163 | `text-base md:text-sm`. |
| SD-47 | Remarks grid | No character counter; the limit is learned from an error. | forms | Medium | S | report-notes-grid.tsx:85-89 | "n / max" under each box. |
| SD-48 | Remarks grid | Unsaved boxes marked by a faint tint only. | a11y | Medium | S | report-notes-grid.tsx:163, 220 | Warning-soft plus a dot. |
| SD-49 | Remarks grid | Decision select 36 px on touch. | touch | Low | S | report-notes-grid.tsx:216 | Fixed by SH-07. |
| SD-50 | Remarks grid | The placeholder carries the instruction; the column label scrolls away. | forms | Low | S | report-notes-grid.tsx:161 | Sticky header; instruction once on the page. |
| SD-51 | Report cards menu | No "Preparing…" while a class's PDF builds; repeat taps build it again. | states | Medium | S | report-cards-menu.tsx:50-68 | Pending item, trigger briefly disabled. |
| SD-52 | Report cards menu | No "One student…" item, though the route supports it. | hierarchy | Low | M | report-cards-menu.tsx:37-38 | Student picker item. |
| SD-53 | Report cards menu | Helper line missing; dropdown, not a bottom sheet, on phones. | consistency | Low | S | report-cards-menu.tsx:47-69 | report-card-print.md. |
| SD-54 | Report cards menu | Trigger 32 px on touch. | touch | Low | S | report-cards-menu.tsx:42 | Fixed by SH-07. |

Report card PDFs themselves (`lib/pdf/report-card.ts`) are untouched by this redesign; only the menu and the pages that feed them are in scope.

## 4. Students and student profile (Phase 4 · 2)

### Students list (also applies to the class roster, which uses the same table)

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SL-01 | student-table | Parent 1 phone is hidden below tablet width. | tables | High | L | student-table.tsx:176, 224 | Card view: photo, name, status / number · class / phone or warning (students-list.md). |
| SL-02 | student-table | Cells never wrap: the phone warning under the name becomes a 350 px line and pushes Status and actions off-screen. | mobile | High | S | student-table.tsx:200-205; table.tsx:85 | Interim: wrap the name cell, short warning; final: card view. |
| SL-03 | student-table | The phone warning is plain 12 px text in the name cell, not a badge by the phone. | consistency | Medium | S | student-table.tsx:201 | Warning badge with icon, same words. |
| SL-04 | roster-controls | Search and filters give no sign of loading; on 3G nothing changes for seconds. | states | Medium | S | roster-controls.tsx:44, 54 | `useTransition`, spinner in the box, `aria-busy`. |
| SL-05 | roster-controls | Search 36 px, Clear 28 px, selects 32 px. | touch | Medium | S | roster-controls.tsx:68-118 | 44 px full-width search with ×. |
| SL-06 | List page | The filtered empty state has no "Clear filters". | states | Medium | S | list/page.tsx:141-146 | §6.8. |
| SL-07 | List page | "N in total" shows the filtered count. | hierarchy | Medium | S | list/page.tsx:116-118 | "3 match" while filtering. |
| SL-08 | student-table | Status badges are outline style with tones that contradict §6.4. | consistency | Medium | L | student-table.tsx:42-47 | StatusBadge. |
| SL-09 | student-table | Call, Drop, Edit, View are 28 px with 2 px gaps; Call and Drop are easy to confuse. | touch | Medium | M | student-table.tsx:236, 269 | 44 px, 8 px apart, or a "⋯" menu. |
| SL-10 | student-table | Previous / Next about 32 px. | touch | Medium | S | student-table.tsx:330-331 | 44 px on touch. |
| SL-11 | student-table | No table label; Student ID before Name. | a11y | Low | S | student-table.tsx:159-177 | `aria-label`; Name first. |
| SL-12 | List page | Primary "Add Student" is last; "Import Excel" vs "Import from Excel". | hierarchy | Low | S | list/page.tsx:120-134 | Primary first; Download in More. |
| SL-13 | List page | Browser print includes the shell and a clipped table. | print | Low | M | none | §12. |
| SL-14 | list loading | Skeleton is desktop rows only. | performance | Low | S | list/loading.tsx:16 | Card skeletons on phones. |

### Students overview and class roster

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CR-01 | Class roster | "N of capacity places filled" uses the **filtered** count: a search shows "3 of 40 places filled" for a nearly full class. | hierarchy | High | S | classes/[classId]/page.tsx:125-127; lib/queries/students.ts getClassRoster | See Q1. |
| CR-02 | Class roster | Nothing marks a full class; Enrol stays offered and fails after choosing a student. | states | Medium | S | page.tsx:160-178 | "Full" badge; note in the enrol dialog. |
| CR-03 | Enrol dialog | Picking a student is a native select of every student outside the class (up to 2,000) with no search. | forms | Medium | L | enroll-student-dialog.tsx:147-164 | Searchable picker reusing `searchStudentsAction`. |
| CR-04 | Enrol dialog | Choosing a student from another class moves them; only a generic paragraph warns. | forms | Medium | S | enroll-student-dialog.tsx:159-174 | "This moves Uwase from S2 B to S2 A"; button "Move to S2 A". |
| CR-05 | Class roster | The whole outside-class list is sent with every visit. | performance | Medium | M | page.tsx:88, 164 | Solved by CR-03's search. |
| CR-06 | Drop student | Confirm button is blue, not destructive; no "Removing…". | consistency | Medium | S | drop-student-button.tsx:208-211 | Destructive + pending label. |
| CR-07 | Class roster | No loading state. | states | Medium | M | no loading.tsx | `<Suspense>` after the 404 check. |
| CR-08 | Class roster | Four header actions wrap, primary last; level and capacity shown twice. | hierarchy | Low | S | page.tsx:123-178 | Primary first; More; drop duplicates. |
| ST-01 | Class card | "Full" is an outline warning badge; no 90% step on the bar. | consistency | Medium | S | class-card.tsx:22, 56-70 | Primary < 90%, warning ≥ 90%, danger + "Full" at 100%. |
| ST-02 | Class card | Long class names truncate with no full text. | a11y | Low | S | class-card.tsx:31 | Wrap. |
| ST-03 | Class card | No class teacher (needs a query change). | hierarchy | Low | — | class-card.tsx:20 | Out of scope (section 13). |
| ST-04 | Overview | Primary "Create Class" last among wrapping buttons. | hierarchy | Medium | S | (index)/page.tsx:64-80 | Primary first, full width on phones. |
| ST-05 | Overview | "No academic year" empty state has no action. | states | Low | S | (index)/page.tsx:105-110 | "Go to settings" for admins. |
| ST-06 | Overview | Grid breakpoints, card padding and Title Case labels off the standard. | consistency | Low | S | (index)/page.tsx:46, 76, 119 | §5; Q5. |

### Student profile

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SP-01 | Profile | Parent 1 phone sits below header actions, identity and six details: calling a parent needs a long scroll. | mobile | High | M | [studentId]/page.tsx:108-232 | Identity → Parent 1 card → details (student-profile.md). |
| SP-02 | Call | "Call" is the phone number as a 20 px link; no visible Call button. | touch | High | S | call-guardian-button.tsx:65-81 | 44 px "Call Parent 1" primary on touch. |
| SP-03 | Profile | The Parent 1 phone warning isn't applied here; a bad number is shown as callable. | states | Medium | S | page.tsx:213-231 | Warning instead of Call; "Edit phone" for admins. |
| SP-04 | Profile | "Other records" lists Discipline, Academic performance and Permissions as "Coming soon"; all are built. | consistency | Medium | S | page.tsx:314-330 | See Q2. |
| SP-05 | Profile | Status badge sits among the action buttons; the name appears twice. | hierarchy | Medium | M | page.tsx:108-175 | One identity block. |
| SP-06 | Profile | Monitor's "Delete student" is 8 px from "Edit details". | touch | Medium | S | page.tsx:129-149 | Move to More or a separate danger area. |
| SP-07 | Enrolment history | Ended rows not muted; no year shown. | hierarchy | Low | S | page.tsx:279-302 | "Class · year · from–to". |
| SP-08 | Profile | No loading state. | states | Medium | M | no loading.tsx | `<Suspense>` skeleton. |
| SP-09 | Profile | Labels 12 px normal weight; h2s 14 px. | consistency | Low | S | page.tsx:60, 210 | §4. |
| SP-10 | Profile photo | 80 px shown, 240 px requested. | performance | Low | S | profile-photo.tsx:204, 222 | 72 / 96 px; request about 2×. |
| SP-11 | Profile | Nothing hidden for print. | print | Low | S | page.tsx | `print:hidden` on actions. |

### Add / edit student, and Excel import

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SA-01 | Add / edit dialog | A server error appears at the top of a 14-field scrolling dialog after tapping Save at the bottom: out of view. | states | High | S | add-student-dialog.tsx:106, 115-122 | Focus the alert or the first invalid field (§6.2). |
| SA-02 | Add / edit dialog | Save is only reachable after scrolling the whole form; no sticky footer. | mobile | Medium | L | add-student-dialog.tsx:148-156 | Bottom sheet (SH-01). |
| SA-03 | Form fields | Required fields (Name, Parent 1) unmarked. | forms | Medium | S | student-form-fields.tsx:104, 180 | "*" + `aria-required`. |
| SA-04 | Form fields | Parent 1 phone has no help text; its warning fires on every keystroke, no icon. | forms | Medium | S | student-form-fields.tsx:190-205 | Help text; warn on blur with icon. |
| SA-05 | Form fields | 14 fields with no "Student" / "Parents" grouping. | hierarchy | Medium | S | student-form-fields.tsx:73-258 | Two `fieldset` groups, Parent 1 first. |
| SA-06 | Add / edit dialog | No "Saving…"; closing discards input without asking. | forms | Low | S | add-student-dialog.tsx:93-96, 152 | §6.1, §6.7. |
| IM-01 | Import dialog | A failed import shows its error at the top, out of view of the Import button. | states | High | S | import-students-dialog.tsx:179-186, 338-346 | Error by the footer, focused. |
| IM-02 | Import dialog | Can be closed mid-import, losing the error. | states | Medium | S | import-students-dialog.tsx:146-149 | Block closing while pending. |
| IM-03 | Import preview | Parent 1 phone hidden on phones. | tables | Medium | S | import-students-dialog.tsx:294-319 | Show it or the warning. |
| IM-04 | Import preview | Nested scrolling lists; result only in a toast. | mobile | Low | S | import-students-dialog.tsx:373 | Let lists flow; note on the page. |
| IM-05 | Import trigger | "Import Excel" vs "Import from Excel"; 32 px file field. | consistency | Low | S | import-students-dialog.tsx:153, 191 | Label; 44 px. |

## 5. Discipline (Phase 4 · 3)

Today, recording a violation from a class roster on a phone takes **5 taps and a page load** (6 with Text Parent 1): name → profile loads → Record Violation → open the select → pick → Record. The target is 3.

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DI-05 | Class roster | No **Record** button per student; recording means opening the profile first. | touch | High | M | discipline/classes/[classId]/page.tsx:184-227 | 44 px Record per row opening the dialog in place (violations list loaded for staff too). |
| DI-06 | Class roster | Still a table at 360 px; names push it sideways; Deducted and Violations hidden. | tables | High | M | page.tsx:154-233 | Card: name + points / ID · −deducted · N violations / Record. |
| DI-23 | Record dialog | The student appears only as grey description text, with no class: a wrong student isn't obvious. Riskier once DI-05 exists. | forms | High | S | record-violation-dialog.tsx:204-209 | Title with name and class (photo needs a query change: out of scope). |
| DI-01 | Dashboard | No fast route into recording. | hierarchy | Medium | M | discipline/(index)/page.tsx:56-81 | Covered by DI-05. |
| DI-02 | Dashboard | Stats stack one per row. | mobile | Medium | S | stat-card.tsx | SH-18. |
| DI-07 | Class roster | Only a text link and a 28 px chevron are tappable. | touch | Medium | S | page.tsx:185-190, 223 | Whole card. |
| DI-08 | Class roster | Whole-class records table: Edit and Undo off-screen. | tables | Medium | M | page.tsx:246-353 | Card view. |
| DI-09 | Class roster | No loading state. | states | Medium | M | no loading.tsx | `<Suspense>` after the 404 check. |
| DI-11 | Student profile | History table of 6–7 columns; Edit and Delete off-screen. | tables | Medium | M | students/[studentId]/page.tsx:282-446 | Card per record. |
| DI-12 | Student profile | Notes hidden below large screens. | mobile | Medium | S | page.tsx:290, 354 | Show on the card. |
| DI-13 | Student profile | Edit 24 px, Delete 28 px, "Edited" trigger 20 px (below the 24 px WCAG minimum). | touch | Medium | S | edit-record-dialog.tsx:71; record-history-dialog.tsx:71 | 44 px on touch. |
| DI-14 | Student profile | Download before Record Violation; primary not full width. | hierarchy | Medium | S | page.tsx:157-184 | §6.6. |
| DI-17 | Student profile | No loading state. | states | Medium | M | no loading.tsx | Skeleton. |
| DI-18 | Violations | Retire / Restore happens on one tap from an unlabelled icon. | forms | Medium | S | violation-status-toggle.tsx:46-61 | Labelled button with confirm. |
| DI-19 | Violations | Table at 360 px; 28 px icon actions. | tables | Medium | M | violations/page.tsx:82-170 | Card view. |
| DI-24 | Record dialogs | Violations are one flat alphabetical list. | forms | Medium | S | record-violation-dialog.tsx:230-252 | `<optgroup>` by category (keeps the native picker). "Frequent" needs a query: out of scope. |
| DI-25 | Record dialogs | Points is a bare number box; the maximum is buried in help text. | forms | Medium | S | record-violation-dialog.tsx:265-278 | − / + steppers, "up to N". |
| DI-26 | Record dialogs | Footer scrolls away; `85vh`. | mobile | Medium | M | record-violation-dialog.tsx:203 | SH-01. |
| DI-27 | Record dialog | Success toast doesn't name the student; "/ 40" hard-coded; no "Recording…". | states | Medium | S | record-violation-dialog.tsx:166-180, 355 | "Recorded for Uwase Aline. 38 / 40 this term." |
| DI-28 | Record dialogs | Text Parent 1 shows no cost or balance; its row is about 20 px tall. | forms | Medium | S | record-violation-dialog.tsx:316-347 | "Sends 1 SMS · 340 left" (existing `getWallet`); 44 px row. |
| DI-31 | Whole-class dialog | Nested scroller; count scrolls away; 36 px rows, 28 px buttons. | touch | Medium | S | record-class-violation-dialog.tsx:390-446 | Sticky "28 of 32 selected"; 44 px. |
| DI-03 | Dashboard | Three header buttons wrap; downloads not in More. | hierarchy | Low | S | page.tsx:56-81 | §6.6. |
| DI-04 | All discipline pages | Term visible only in descriptions; switcher only on the dashboard for admins. | consistency | Low | S | term-switcher.tsx:47-49 | Term chip in the header (§6.6). |
| DI-10 | Class roster | Print includes the shell. | print | Low | M | none | §12. |
| DI-15 | Student profile | "Starting points 40" takes a whole card on phones. | hierarchy | Low | S | page.tsx:187-225 | Big "32 / 40" + term. |
| DI-16 | Student profile | Hand-built empty state with different wording. | consistency | Low | S | page.tsx:267-280 | EmptyState, success tone. |
| DI-20 | Violations | "Retired" vs "Switched off". | consistency | Low | S | violations/page.tsx:131 | **Resolved:** keep "Retired"; design files updated. |
| DI-21 | Violation dialog | Points has no numeric keypad hint. | forms | Low | S | violation-dialog.tsx:163-168 | `inputMode="numeric"`. |
| DI-22 | Violations | No loading state. | states | Low | S | no loading.tsx | Skeleton. |
| DI-29 | Record dialog | No violations: no Add for admins, no "ask an administrator" for staff. | states | Low | S | record-violation-dialog.tsx:212-215 | discipline.md States. |
| DI-30 | Record dialogs | Closing discards input without asking. | forms | Low | S | record-violation-dialog.tsx:188-193 | §6.7. |
| DI-32 | Whole-class dialog | No Undo in the success toast. | states | Low | M | record-class-violation-dialog.tsx:202-224 | Only if the action already returns the id; otherwise out of scope. |
| DI-33 | Record dialogs | "Today" is computed in UTC: from 00:00 to 02:00 Kigali time it defaults to yesterday. | forms | Low | S | record-violation-dialog.tsx:102 | Kigali date for the default. |

## 6. Permissions (Phase 4 · 4)

Marking a student returned on a phone today: open the Out/Overdue filter, **scroll a 9-column table sideways**, tap a 28 px "Returned", confirm. Target: 2 taps, no sideways scroll.

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PM-01 | permission-table | 9 columns at 360 px; **Mark returned** is in the last column, about 1,000 px to the right. | tables | High | M | permission-table.tsx:71-206 | Card per permission with a visible 44 px Mark returned (permissions.md). |
| PM-12 | Grant dialog | Leaves / Back by are bare `datetime-local` (phone's format, about 4 taps each); no quick chips. | forms | High | M | grant-permission-dialog.tsx:239-268 | Decision D2. |
| PM-13 | Grant dialog | No height limit at all: on a 360 × 640 phone the top or the Grant button can be cut off. | mobile | High | S | grant-permission-dialog.tsx:72 | Bottom sheet (SH-01); interim `max-h-[90dvh] overflow-y-auto`. |
| PM-02 | Mark returned | 28 px button labelled "Returned" (reads like the status); confirm doesn't say the time. | touch | Medium | S | mark-returned-button.tsx:62-75 | 44 px "Mark returned"; "…returned at 14:32?". |
| PM-03 | Status filter | Chips about 34 px; the active chip's count is 3.89:1. | contrast | Medium | S | permissions/page.tsx:150-168 | Full-opacity text; 44 px on touch. |
| PM-04 | Status badge | Out and Not left yet tones are swapped against §6.4; Overdue has no clock icon. | consistency | Medium | S | permission-status-badge.tsx:5-10 | §6.4 tone map. |
| PM-05 | Stat cards | Stack one per row; not tappable. | mobile | Medium | S | permissions/page.tsx:114-142 | 2 per row; link to the matching filter. New figures need queries: out of scope. |
| PM-06 | Header | Download before Grant permission. | hierarchy | Medium | S | permissions/page.tsx:96-110 | Primary first, full width. |
| PM-08 | Mark returned, Text parent | A dropped connection throws to the error page instead of a toast. | states | Medium | S | mark-returned-button.tsx:41-52; text-parent-button.tsx:70-83 | Catch; error toast that stays. |
| PM-14 | Grant dialog | The slip is offered only in a toast that vanishes in about 4 s. | states | Medium | S | grant-permission-dialog.tsx:157-186 | Inline "Permission granted. Open slip". |
| PM-15 | Grant dialog | A dropped connection loses the typed form. | states | Medium | S | grant-permission-dialog.tsx:148-155 | Catch; keep the form; "Try again". |
| PM-07 | permission-table | Text parent (24 px) and SMS badges inside "Granted by"; Slip 28 px; full dates even for today. | hierarchy | Low | S | permission-table.tsx:115-198 | Card actions; dates only when not today. |
| PM-09 | Empty states | Generic filter-empty wording. | states | Low | S | permissions/page.tsx:177-182 | permissions.md States. |
| PM-10 | Loading | Skeleton has 8 columns, the table 9. | states | Low | S | permissions/loading.tsx:26 | Match the layout. |
| PM-11 | Sort | Newest first; page file wants Overdue first. | hierarchy | Low | — | lib/queries/permissions.ts | Out of scope (query); the Overdue chip covers it. |
| PM-16 | Student picker | No photo; "Change" is 28 px. | forms | Low | S | grant-permission-dialog.tsx:371-394 | 44 px; photo needs a query: out of scope. |
| PM-17 | Grant dialog | Text Parent 1 shows no cost; closing discards without asking. | forms | Low | S | grant-permission-dialog.tsx:270-305 | Cost line via `getWallet`; §6.7. |

The A5 slip PDF (`lib/pdf/permission-slip.ts`) is untouched.

## 7. Dashboard (Phase 4 · 5)

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DB-01 | Header search | Fixed 144 px search leaves about 28 px for the school name at 360 px (same root cause as SH-02). | mobile | High | M | student-search.tsx:213 | Icon that expands to full width. |
| DB-04 | Header search | The active result's number and class line is 4.34:1. | contrast | High | S | student-search.tsx:294, 301 | `bg-primary-soft` for the active row, or full-contrast meta. |
| DB-02 | Header search | Input 36 px, clear button 24 px. | touch | Medium | S | student-search.tsx:244-260 | 44 px. |
| DB-03 | Header search | A failed request says "No students match", so a network error looks like the student doesn't exist. | states | Medium | S | student-search.tsx:137-147, 273 | "Search failed. Try again". |
| DB-06 | Dashboard | No key figures; counts are buried in card footers although the page already loads them. | hierarchy | Medium | M | (overview)/page.tsx:44-62, 104-117 | Up to 4 stat cards, 2 × 2 at 360 px. |
| DB-07 | Dashboard | No identity strip: an 80 px logo beside the h1 "Dashboard"; title, description and buttons squeezed into about 230 px. | mobile | Medium | S | (overview)/page.tsx:66-101 | 40 px logo, school name, year · term chip. |
| DB-08 | Feature cards | About 190 px each on phones: 7 cards ≈ 1,300 px of scrolling. | mobile | Medium | S | feature-card.tsx:32-65 | Compact horizontal cards below `sm`. |
| DB-05 | Header search | Every non-Active status gets the same warning tint. | consistency | Low | S | student-search.tsx:307-311 | StatusBadge. |
| DB-09 | Dashboard | Heading jumps from h1 to h3. | a11y | Low | S | (overview)/page.tsx:104 | h2 "School features". |
| DB-10 | Dashboard | No attention list ("No SMS left" is already derivable). | hierarchy | Low | S | (overview)/page.tsx:59-61 | Show only when non-empty; other rows need queries. |
| DB-11 | Loading | Skeleton doesn't match the layout. | performance | Low | S | (overview)/loading.tsx:7-26 | Match it. |
| DB-12 | Dashboard | 32 px section gaps at 360 px; `max-w-[96rem]`; no getting-started lines for a new school. | spacing | Low | S | (overview)/page.tsx:65 | §5; dashboard.md States. |

## 8. Messaging and the SMS wallet (Phase 4 · 6)

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| MS-10 | Compose | Below desktop width the cost summary and Send come after a recipient table of up to 300 rows; the summary is sticky only on desktop. | mobile | High | M | compose-broadcast.tsx:210, 408 | Sticky cost card above Send on phones (messaging.md). |
| MS-11 | Compose | "Balance after sending" never appears before the confirm step; "Left in the wallet" shows today's balance. | hierarchy | High | S | compose-broadcast.tsx:453-456 | "Balance after sending" = balance − billed (already computed); danger + "Not enough SMS" if negative. |
| MS-01 | History | 5 never-wrapping columns; the Outcome counts are off-screen at 360 px. | tables | High | L | broadcast-history.tsx:37-71 | Card list (ResponsiveTable). |
| MS-21 | Delivery report | 6 columns; Status and the failure reason off-screen; Check last. | tables | High | L | broadcast-recipients.tsx:52-96 | Card per parent. |
| MS-02 | Wallet | "Request messages" stays secondary at 0 SMS. | hierarchy | Medium | S | wallet-card.tsx:33, 62 | Primary when empty. |
| MS-03 | Messaging page | Wallet plus four stat cards stack; history starts about 5 cards down. | mobile | Medium | S | messaging/(index)/page.tsx:87-119 | 2 per row (SH-18). |
| MS-04 | Loading | No wallet block in the skeleton: the page jumps. | states | Medium | S | messaging/(index)/loading.tsx:11-28 | Add it. |
| MS-05 | Failed notices | "Why it failed" hidden below large screens; 24 px buttons; not a callout. | mobile | Medium | M | failed-notices.tsx:40-104 | Reason on the card; 44 px; danger callout. |
| MS-06 | Check all | Refreshes the whole page every 3 s, even in a hidden tab, with no backoff. On 3G requests pile up. | performance | Medium | S | auto-refresh.tsx:21-27 | Pause when hidden, skip while one is running, back off. |
| MS-12 | Compose | The summary shows only the total, not "212 parents × 1 SMS". | hierarchy | Medium | S | compose-broadcast.tsx:447-452 | Add the line from existing values. |
| MS-13 | Compose | Why Send is blocked is in grey text with no link to request more. | forms | Medium | S | compose-broadcast.tsx:459-463 | Danger tone, icon, link. |
| MS-14 | Compose | Skipped parents have no "See who"; the reason is in a tooltip. | states | Medium | M | compose-broadcast.tsx:380-446 | "6 parents skipped. See who" (client-side filter). |
| MS-15 | Confirm | "Send now" with no count; no "Sending…"; can be closed mid-send. | forms | Medium | S | compose-broadcast.tsx:476-512 | "Send 212 SMS" → "Sending…"; block closing. |
| MS-16 | Compose | Recipient table: the Number column is off-screen; search 36 px; checkboxes about 40 × 32. | tables | Medium | M | compose-broadcast.tsx:281-342 | Card rows; whole card ticks. |
| MS-17 | Compose | Each tick re-renders every row and replans recipients: likely lag on low-end phones. | performance | Medium | M | compose-broadcast.tsx:133-136, 354-393 | Memoised rows. |
| MS-18 | Compose | No loading state while all students load. | states | Medium | S | messaging/new/ | Skeleton. |
| MS-22 | Delivery report | Status counts aren't filters; nothing says "Accepted" isn't "delivered". | hierarchy | Medium | M | [broadcastId]/page.tsx:82-97 | Filter chips; help text. |
| MS-23 | Retry | The dialog gives no SMS total and no balance; Retry is hidden without explanation while sending. | forms | Medium | M | retry-failed-button.tsx:59-68 | Total; balance (see Q4); "Retry is available when sending finishes". |
| MS-24 | Check | 24 px buttons, all named "Check". | touch / a11y | Medium | S | check-delivery-button.tsx:53-62 | 44 px; "Check delivery to …". |
| MS-25 | Delivery report | Refreshes up to 500 rows every 4 s, even hidden. | performance | Medium | S | auto-refresh.tsx:21-27 | As MS-06. |
| MS-07 | Status badge | Accepted and Sending tones swapped against §6.4; 20 px pill. | consistency | Low | S | sms-status-badge.tsx:6-23 | StatusBadge; words unchanged. |
| MS-08 | Wallet | Raw teal classes. | consistency | Low | S | wallet-card.tsx:42 | SH-32. |
| MS-19 | Compose | Leaving discards the message without asking. | forms | Low | S | compose-broadcast.tsx:96-100 | Leave guard. |
| MS-20 | Compose | 12 px muted counter; Message before Recipients. | hierarchy | Low | S | compose-broadcast.tsx:212-259 | `text-sm`; consider the page-file order. |
| MS-26 | Delivery report | No loading state; generic title "Message". | states | Low | S | messaging/[broadcastId]/ | Skeleton. |

## 9. Staff (Phase 4 · 7)

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SF-01 | Directory | Contract, Department and Hired hidden on phones; the rest likely still scroll sideways. | tables | High | L | staff-table.tsx:144-152, 185, 201 | Card view. |
| SF-10 | Assignments | **End** ends a teaching post on one tap, no confirmation; 28 px ghost button. | forms | High | S | assignment-list.tsx:45-63, 113-128 | Confirm "End Jean's S2 A Mathematics post? History is kept."; destructive. |
| SF-11 | Leave | Approve and Reject apply on one tap; Reject has no spinner; a decision note can't be entered although the server accepts one. | forms | High | M | leave-panel.tsx:112-135, 290-314 | Decision dialog with optional note (Q3). |
| SF-02 | Directory | Search 36 px, Clear 28 px, paging 32 px, chevron 28 px; tapping the row does nothing. | touch | Medium | S | staff-filters.tsx:83-145; staff-table.tsx:206-272 | 44 px; card is the target. |
| SF-03 | Directory | Empty states without "Clear filters" / "Add staff member". | states | Medium | S | staff/(index)/page.tsx:181-194 | §6.8. |
| SF-12 | Attendance | Summary leaves out On leave, so the tiles don't add up. | states | Medium | S | attendance-panel.tsx:60-68, 271-286 | Add the tile. |
| SF-13 | Attendance | Six tiles stack one per row at 360 px. | mobile | Medium | S | attendance-panel.tsx:271 | 2 per row. |
| SF-14 | Attendance | One day per dialog; 28 px trigger; no "Recording…"; minutes field without keypad hint. Same 28 px on Log request and Add assignment. | forms | Medium | S | attendance-panel.tsx:157-264 | 44 px; pending label; `inputMode`. |
| SF-15 | Attendance | On phones "Late by" and Notes are hidden while "Recorded by" stays. | tables | Medium | S | attendance-panel.tsx:310-339 | Card: date + status, late, notes. |
| SF-17 | Profile | No loading state (5 queries). | states | Medium | S | staff/[staffId]/ | Skeleton. |
| SF-04 | Directory | Status badge style differs from the rest of the app. | consistency | Low | S | staff-table.tsx:26-32 | StatusBadge. |
| SF-05 | Add staff | No required marks, no name autocomplete, no phone help; 32 px Staff ID box. | forms | Low | S | add-staff-dialog.tsx:172-308 | §6.2. |
| SF-16 | Attendance, leave | Outline badges; Excused and On leave tones differ from §6.4. | consistency | Low | S | attendance-panel.tsx:43-49 | StatusBadge. |
| SF-18 | Profile | Mixed heading sizes; 12 px labels; phone not a call link. | hierarchy | Low | S | [staffId]/page.tsx:67-326 | §4; `tel:` link. |
| SF-19 | Leave | No working-days count before submitting; Reason is one line. | forms | Low | S | leave-panel.tsx:201-235 | Show days; textarea. |

## 10. System Monitor area, Settings, Deleted (Phase 4 · 8)

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| SM-01 | /system | The page is "Schools", but the schools grid comes last, after stats, requests, provider, administrators, up to 200 account links and monitors. No in-page navigation. | hierarchy | High | M | system/(index)/page.tsx:139-174 | Section bar (Schools · SMS · Accounts · Finances); schools right after stats; collapse links. |
| SM-02 | SMS requests | 6-column table; Approve / Reject off-screen at 360 px: the one task monitors do on phones. | tables | High | M | credit-requests-panel.tsx:52-104 | Card per request with visible Approve / Reject. |
| SM-03 | School card | Footer squeezes three buttons and the "Off: …" text into about 272 px; "Deleted" likely clipped. | mobile | High | S | school-card.tsx:34, 108-136 | "Manage ▾" on phones, or wrap. **Confirm in a browser.** |
| SM-04 | Allocate / Reduce / Approve | The current balance is shown, but the button only says "Allocate" / "Reduce" and nothing shows the balance after. Allocate and Reduce triggers look the same. (Downgraded from High on checking.) | forms | Medium | S | allocate-credit-dialog.tsx:190, 232; decide-credit-request-dialog.tsx | "Allocate 500 SMS · wallet becomes 1,200"; destructive style for Reduce. |
| SM-05 | Add monitor | That an existing account's school memberships end is said only after submitting. | forms | Medium | S | add-monitor-dialog.tsx:104-131 | Say it before submit. |
| SM-06 | Dark theme | Muted text on `secondary` is 4.04:1; the features "Off" chip is 11 px. | contrast | Medium | S | school-features-dialog.tsx:174 | `bg-muted` or foreground text; ≥ 12 px. |
| SM-07 | Dark fields | Field edges 1.41:1. | contrast | Medium | S | globals.css | D1 (SH-04). |
| SM-08 | Many triggers | Approve, Reject, Allocate, Copy, Send again, delete link, Deactivate, Switch provider: all 28 px. | touch | Medium | M | credit-requests-panel.tsx:225-236 and others | SH-07. |
| SM-09 | Action buttons | Labels never change while pending; several errors only as a toast. | states | Medium | M | sms-provider-switch.tsx:138-169 | "…ing" labels; inline alert. |
| SM-10 | Create school | About 10 fields: no required marks, footer scrolls, first invalid field not focused, closing discards. | forms | Medium | M | create-school-dialog.tsx:115-311 | Sticky footer, "*", focus, discard confirm. |
| SM-17 | Finances, budgets | Edit and Remove 28 px with 2 px between them. | touch | Medium | S | finances-panel.tsx:231-309; budget-panel.tsx:165-192 | 44 px, 8 px apart. |
| SM-18 | Finances, budgets | 4–6 money columns scroll; actions off-screen. | tables | Medium | M | finances-panel.tsx:125-256; budget-panel.tsx:116-215 | Card view. |
| SM-19 | Cost / revenue / budget dialogs | No height limit; footer not sticky. | mobile | Medium | S | cost-dialog.tsx:99 | SH-01. |
| SM-25 | Monitor in a school | No persistent "You are a System Monitor in …" bar; "All schools" crowds the header. | hierarchy | Medium | M | school-header.tsx:66-74 | Slim info bar (system-monitor.md). |
| SM-27 | Deleted | No loading state. | states | Medium | S | deleted/ | Skeleton. |
| SM-28 | Deleted | Restore is the rightmost column, off-screen. | tables | Medium | S | deleted/page.tsx:76-227 | Card with full-width Restore. |
| SE-01 | Settings profile | Saving gives only a toast; no unsaved / saved state; no leave guard. | states | Medium | S | school-profile-form.tsx:70-113 | §8. |
| SE-02 | Academic calendar | Edit dates and Make current off-screen at 360 px. | tables | Medium | M | academic-calendar.tsx:100-145 | Card per term. |
| SE-03 | Academic calendar | 28 px buttons; labels don't change while pending. | touch | Medium | S | academic-calendar.tsx:189-375 | 44 px; "Saving…". |
| SM-11 | /system | 24 px gutter at 360 px. | spacing | Low | S | system/(index)/page.tsx:76 | SH-28. |
| SM-12 | /system | 5 stats stack. | mobile | Low | S | page.tsx:103 | SH-18. |
| SM-13 | Account links | Expiry only as a date, not "expires in 2 days". | hierarchy | Low | S | account-links-panel.tsx:117-121 | Relative expiry. |
| SM-14 | SMS provider | Current provider not shown as a clear status. (Hidden-when-unconfigured is a product decision: kept.) | hierarchy | Low | S | sms-provider-panel.tsx:31-68 | "Sending with SwiftQom". |
| SM-15 | Reactivate monitor | Restores sign-in on one click. | forms | Low | S | monitor-access-button.tsx:173-179 | Light confirm. |
| SM-16 | /system loading | Skeleton order differs from the page. | states | Low | S | system/(index)/loading.tsx:11-23 | Match it. |
| SM-20 | Finances | Over/under budget not in words on the overview. | a11y | Low | S | finances-panel.tsx:37-48, 157-167 | "Over budget by RWF 40,000". |
| SM-21 | Budgets | Only previous/next; up to 5 header actions wrap. | hierarchy | Low | M | budget-panel.tsx:246-275 | Period chips; More. |
| SM-22 | Finances | Headings skip h2. | a11y | Low | S | finances-panel.tsx:189, 263 | h2. |
| SM-23 | Finances | Errors show "Could not load schools". | states | Low | S | app/system/error.tsx:24-25 | Own error page. |
| SM-24 | Finances | Empty state has no action. | states | Low | S | finances-panel.tsx:102-107 | Add cost. |
| SM-26 | View as | "Back to my view" 28 px; no switching feedback. | touch | Low | S | view-as.tsx:58, 82-89 | 44 px; "Switching…". |
| SM-29 | Deleted | Three full empty states stack; reachable only from the /system card. | consistency | Low | S | deleted/page.tsx:250-251 | One empty state. |
| SE-04 | Settings profile | Phone and email without autocomplete or help. | forms | Low | S | school-profile-form.tsx:32-101 | §6.2. |
| SE-05 | Academic calendar | Finished years shown in full forever. | hierarchy | Low | S | academic-calendar.tsx:56-58 | Collapse them. |

## 11. Login, set-password, change-password (Phase 4 · 9)

The recent login design is intact; inputs on login are already 44 px with a clear pending state.

| ID | Where | Issue | Cat. | Sev. | Eff. | Evidence | Fix |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AU-01 | Login | 295 KB background served at every width. | performance | Medium | S | login/page.tsx:99 | Decision D3. |
| AU-02 | Login | No Show / Hide password. | forms | Medium | S | login-form.tsx:106-117 | auth.md. |
| AU-06 | Set password | Fields 32 px (login uses 44). | touch | Medium | S | set-password-form.tsx:93-137 | `h-11 sm:h-10`. |
| AU-07 | Set password | No Show / Hide; no live rules checklist or match line. | forms | Medium | M | set-password-form.tsx:115-139 | auth.md. |
| AU-08 | Set password | 24 px padding twice and vertical centring: with the keyboard open the button is likely pushed off-screen. | mobile | Medium | S | set-password/[token]/page.tsx:35, 58 | 16 px padding; top-align on phones. |
| AU-11 | Change password | Three 32 px fields. | touch | Medium | S | change-password-form.tsx:66-103 | 44 px. |
| AU-12 | Change password | No Show / Hide; no checklist. | forms | Medium | M | change-password-form.tsx:65-107 | As AU-07. |
| AU-03 | Login | The error isn't focused and sits above the fields. | a11y | Low | S | login-form.tsx:70-88 | Above the button, focused; wording unchanged. |
| AU-04 | Login | Grey text on the lightest part of the overlay is about 4.4:1. | contrast | Low | S | login/page.tsx:100, 118, 130 | White text (about 5.4:1). Confirm on the real photo. |
| AU-05 | Login | Autofocus can raise the keyboard over the heading. | mobile | Low | S | login-form.tsx:98 | Autofocus on desktop only. |
| AU-09 | Set password | No "Saving…"; error not focused. | states | Low | S | set-password-form.tsx:81-144 | auth.md. |
| AU-10 | Set password | Expired-link wording doesn't say who to ask. | consistency | Low | S | set-password/[token]/page.tsx:71-75 | Name the school administrator or Prime Systems Hub. |
| AU-13 | Change password | Same padding and pending issues as AU-08 / AU-09. | mobile | Low | S | change-password/page.tsx:51, 67 | As above. |

## 12. Inventories

**Pages with no loading state (14).** deleted · discipline class roster, student profile, violations · messaging compose, delivery report · staff profile · student profile · class roster · studies level, class marks, mark sheet, results, remarks.

**Status badge implementations to replace with one `StatusBadge` (SH-14).** Outline badge + coloured text: student-table.tsx:42, students/[studentId]/page.tsx:50, staff-table.tsx:26, staff/[staffId]/page.tsx:59, attendance-panel.tsx:43, leave-panel.tsx:33, studies/classes/[classId]/page.tsx:33, permission-status-badge.tsx:7. Soft pills: sms-status-badge.tsx, credit-request-status.tsx, student-search.tsx:308. Ad hoc: school-admins-panel, system-monitors-panel, sms-provider-panel, academic-calendar, class-card, staff profile, student profile enrolments.

**Raw colours.** Messaging teal (2 places). Auth pages use slate and blue classes and one raw hex decoratively (kept: approved login design).

**Bare date fields.** Only Grant permission (2 fields, D2).

**Icon buttons without labels.** None found; the problem is size, not labelling.

## 13. Out of scope: these would need server, query or auth changes

Not part of this redesign unless you decide otherwise:

1. Class teacher on class cards and the roster (ST-03).
2. A school-wide "18 students can't receive SMS" count and filter; class and enrolment filters on the Students list.
3. "Overdue from permission" on the dashboard; "Back today" and "This term" permission figures (PM-05).
4. Full enrolment history across years on the profile.
5. True totals while filters are active (CR-01, SL-07): the UI fix is wording only (Q1).
6. Student photos in the record and grant dialogs (DI-23, PM-16).
7. A "Frequent violations" group (DI-24); Overdue-first sorting (PM-11).
8. Undo in the whole-class toast, unless the action already returns the record id (DI-32).
9. Caching the school-access lookup (SH-27) touches `lib/authz.ts`; it changes no behaviour, but your rules exclude auth changes, so it needs your OK.

## 14. Needs a real phone to confirm (checked during Phase 4)

- Header width at 360 and 412 px for a school user and a monitor (SH-02, DB-01); the search results panel position.
- Dialog height with the Android keyboard open: Grant permission, Record violation, Enrol, Add student, Create school (SH-01, PM-13, DI-26).
- Real table widths at 360 px: class roster, discipline history, permissions, staff, results (DI-06, PM-01, SF-01, SD-38).
- Whether the numeric keypad's action key sends Enter (Enter-moves-down) or jumps to the next field (mark grid).
- Typing lag on a low-end Android: 60 × 5 mark grid, 300-row SMS recipients (SD-29, MS-17).
- What happens offline during Save (SD-16, SD-45, PM-08, PM-15).
- The sheet close button colour on navy (SH-10); toast position over the header (SH-13).
- School card footer clipping on /system (SM-03); login text contrast on the real photo (AU-04).
- Browser print preview of results, rosters and the mark sheet.

## 15. Changes to the design system made during this audit

- `pages/marks-entry.md`: marks are whole numbers; `inputMode="numeric"` (SD-36).
- `MASTER.md` §10: the focus ring becomes solid with an offset; the old `/50` ring failed 3:1 (SH-09).
- `MASTER.md` §6.4 and `pages/discipline.md`: violations keep the word **Retired** (DI-20).
- `pages/system-monitor.md`: the SMS provider panel stays hidden when nothing is configured (SM-14).
