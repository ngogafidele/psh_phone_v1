# Page override: System Monitor area

Routes: `/system` (schools overview, SMS requests and allocation, provider switch,
system monitors, account links), `/system/finances`, `/system/finances/budgets/[period]`.
Components: `components/schools/*`, `components/finance/*`, `layout/system-header.tsx`.
Also: a monitor inside a school (`/schools/[id]/deleted`, "View school as").

**Who and where:** Prime Systems Hub staff (a handful of people), mostly on desktop,
sometimes on a phone to approve an SMS request. Power users; denser is fine, but
every action changes money, access or a school's setup, so clarity beats speed.

## Overrides to MASTER

| MASTER rule | Here instead | Why |
| --- | --- | --- |
| Light theme | **Dark theme** (`data-theme="monitor-dark"`, the `.dark` tokens) on `/system/*` only. School pages a monitor visits stay light. | Existing, deliberate: tells a monitor which "side" they are on. |
| Card view below `md` | Same rule; desktop may show more columns (≥ xl) | Monitors use wide screens. |
| Status `-strong` = darker | In dark, `-strong` = the **lighter** tints (`#4ade80`, `#fbbf24`, `#fca5a5`, `#22d3ee`) | Contrast on dark surfaces. |

## Structure

- **Section navigation** on `/system`: the page is long (Schools, SMS, Accounts, Monitors, Provider). Add an in-page tab/segment bar at the top (**Schools · SMS · Accounts · Finances**), each section with an `id` so the tab is a link (`#sms`) and Back works. On mobile the bar wraps; no sideways scroll. Finances remains its own page (link).
- **Schools:** cards (logo 40 px box on white, name, classification, students count, SMS balance, switched-off features count) → open school. Actions per school (Features, Classification, Allocate/Reduce SMS) in a "Manage ▾" menu on mobile, buttons on desktop.
- **SMS requests:** pending first, each as a card with school, amount, requested by, date (DD/MM/YYYY), and **Approve** (primary) / **Reject** (destructive outline) visible. Confirm dialogs restate school and amount.
- **Provider switch:** current provider as a large status ("Sending with SwiftQom"), the switch behind a confirm that explains the effect.
- **Account links:** table/cards with the person, purpose, expiry ("expires in 2 days"), Copy / Send again / New link. Copy gives a visible "Copied" state (not only a toast).
- **Finances & budgets:** amounts in RWF, tabular, right-aligned; period chips (Sep–Dec, Jan–Apr, May–Aug) and year switcher; budget vs actual with words ("Over budget by RWF 40,000") not only red/green.

## Monitor inside a school

- A persistent but slim **"You are a System Monitor in <School>"** bar (info tone) with "All schools" link, already labelled; keep it visible on mobile.
- "View school as" active: a warning-tone bar "Viewing as Staff. Your actions are still a monitor's. **Stop**".
- Deleted page: restore actions as outline buttons with confirm.

## States

- No pending SMS requests: "No SMS requests waiting." (muted).
- Provider not configured: keep today's behaviour (the panel is hidden when no provider is set up). That is a standing product decision, not a design gap.
