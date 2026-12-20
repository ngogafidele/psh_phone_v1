# Page override: School dashboard

Route: `/schools/[id]` (`app/schools/[schoolId]/(overview)/page.tsx`). Components:
`components/dashboard/feature-card.tsx`, `shared/stat-card.tsx`, header student search.

**Who and where:** everyone in the school, first screen after login, mostly on a
phone. It must answer "what's the state of my school today?" and "where do I go?"
in one screen, quickly, on a slow connection.

## Layout (360 px first)

1. **School identity strip:** school logo (fixed 40 px box) + school name + **"2026-2027 · Term 1"**. Greeting optional, one line, never above the figures.
2. **Student search** (full width, 44 px). It is the most common next step.
3. **Key figures**, 2 × 2 at 360 px, 4 in a row ≥ lg. Only figures the dashboard already computes and the user may see (e.g. students, classes, staff, out on permission / SMS left). Each: label · figure · one context line · link if it leads somewhere.
4. **Attention list** (only when non-empty and only from data already on the page): e.g. "2 students overdue from permission", "No SMS left", "18 students have no usable Parent 1 phone". Each row = icon + sentence + link. Warning/danger tone with words.
5. **Module cards:** one per feature the user is offered (`getFeatureNav`; never unbuilt or switched-off ones). Card = accent icon chip (40 px) + feature name (h3) + one-line purpose + the feature's key count if already available. 1 column at 360 (compact horizontal card: icon left, text right, chevron), 2 at `sm`, 3 at `lg`. Whole card is the link; 72 px min height on mobile.

## Overrides to MASTER

| MASTER rule | Here instead | Why |
| --- | --- | --- |
| Stat figures 24/30 px | Same, but max 4 figures; more go to the feature page | Avoids a wall of numbers on a phone. |
| Feature accents identity only | Accent icon chip + 3 px top bar on module cards (existing pattern) | Recognition across the app. |

## Not here

No charts on the dashboard on mobile (cost and clutter); Download ▾ stays available in the header's "More". No "Coming soon" cards for unbuilt features.

## States

- Loading: identity strip, 4 stat skeletons, 6 card skeletons (exists as `loading.tsx`; match the new layout).
- New school, no data: figures show 0 with a getting-started line per empty area ("Create your first class").
