# Page override: Marks entry

Routes: `/schools/[id]/studies/classes/[classId]` (the class's subjects for a term) and
`…/subjects/[subjectId]` (the mark sheet). Components: `components/studies/marks/*`
(`mark-grid.tsx`, `assessment-dialog.tsx`, `term-links.tsx`).

**Who and where:** teachers of the subject, DOS, admins. Often entered on a phone
from a paper list, 30–60 students × 2–5 tests, in one sitting. Speed and "did it
save?" matter more than anything else on this page. Others see it read-only.

## Overrides to MASTER

| MASTER rule | Here instead | Why |
| --- | --- | --- |
| Tables become cards below `md` (§6.3) | **Stays a grid at every width**, in its own scroll container | Typing column by column down a list is the task; cards would break it. |
| Inputs 44 px tall on touch | Mark cells **40 px tall, min 64 px wide** on touch; 36 px on mouse | 44 px rows make a 50-student sheet too long to scan; 40 px with 4 px row gap still meets 24 px WCAG minimum and is comfortable with a numeric keypad. |
| Body text 14 px | Mark cell text **16 px**, `tabular-nums`, right-aligned | Prevents focus zoom; digits line up. |

## Layout

- **Sticky first column:** student name (and number on desktop), `sticky left-0 bg-card z-10`, max 40% of the viewport width at 360 px, name wraps to two lines rather than truncating.
- **Sticky header row:** test name + "/ max" (e.g. "CAT 1 / 20"), `sticky top-0`. Inside the grid's own container (height `calc(100dvh − header − action bar)`), so both stickies work together.
- **Right-hand computed columns** (subject total, %) are read-only, `bg-muted`, and visually distinct from inputs (no border, no focus).
- Above the grid: class · subject · **term** chip, the "/ max" for the subject, and the term switcher (`term-links`). Add test (CAT / exam) is a secondary button here, not inside the grid.
- **Sticky save bar** (exists, `sticky bottom-4`): keep, make it full-width on mobile and respect the safe area (`pb-[env(safe-area-inset-bottom)]`). Contents: saved-state text (MASTER §8) on the left, **Save marks** primary button on the right.

## Keyboard and entry

- `inputMode="numeric"` (marks are whole numbers: `parseScore` in `lib/marks.ts` accepts digits only; half marks would be a server-rule change, out of scope), `enterKeyHint="next"`.
- **Enter = next student, same test** (existing; keep). **Shift+Enter = previous.** Arrow Up/Down move rows; Arrow Left/Right move tests **only when the caret is at the start/end** of the value. Tab follows row order (left → right, then next row).
- On the last student, Enter moves to the **Save marks** button.
- Select the cell's content on focus, so typing replaces.
- **Out-of-range value** (above the test's max, negative, not a number): cell turns `danger-soft` with a `danger-strong` border and an inline message under the grid ("Mugisha Eric, CAT 1: 23 is above the maximum of 20"). Do not block moving on; block **Save** and say how many cells need fixing. This check only mirrors the rule the server already applies (`parseScore` in `lib/marks.ts`); the server stays the authority and is not changed.
- **Changed, unsaved cells:** `warning-soft` background **plus** a small dot icon in the cell corner (not colour alone). The save bar says "12 unsaved changes".
- An empty cell and 0 are different. Empty shows a faint "–" placeholder; 0 is a real mark.

## Saved state

- "Saving…" (spinner, button disabled) → "Saved 14:32" (success tone, stays visible) → cells lose their unsaved marks.
- Failure: "Not saved. Your marks are still on screen. Try again." Keep every typed value; never clear the grid on error.
- Leaving with unsaved changes asks first.

## Read-only view

Same grid, plain text cells (no input chrome), and a short banner: "You can view
these marks. Only the subject's teachers, the DOS and administrators can change
them." No disabled-looking inputs.

## States

- No tests yet: empty state "No CATs or exam yet for this term. **Add test**".
- No students enrolled: "No students in S2 A this year." (link to the class roster).
- Loading: skeleton grid of 8 rows × the test count.

## Print

Browser print of the mark sheet: full table, no sticky positioning (`print:static`), no inputs (print the values), landscape for > 4 tests.

## Acceptance

- At 360 px: name column + at least 2 test columns visible; horizontal scroll only inside the grid; save bar never covers the last row (bottom padding = bar height).
- 40 marks can be typed with the numeric keypad without touching the screen between them.
- Saved state is visible without scrolling after saving.
