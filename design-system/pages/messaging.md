# Page override: Messaging and the SMS wallet

Routes: `/schools/[id]/messaging` (history + wallet; admins only), `/messaging/new`
(compose + recipients), `/messaging/[broadcastId]` (delivery report). Components:
`components/messaging/*` (`wallet-card.tsx`, `compose-broadcast.tsx`,
`multi-part-warning.tsx`, `sms-editor.tsx`, `broadcast-recipients.tsx`,
`sms-status-badge.tsx`, `check-delivery-button.tsx`, `retry-failed-button.tsx`).

**Who and where:** school administrators. SMS costs the school money and reaches
parents, so the page must make **balance, cost and recipients unmistakable before
sending**, and make delivery results honest afterwards.

## Wallet card (top of /messaging, and summarised on /messaging/new)

- Big figure: **"340 SMS left"** (tabular). Under it: pending request, if any ("Request for 1,000 SMS · Awaiting approval").
- Low / empty: warning tone below a low threshold *if one exists in code*; danger tone at 0 with the words "No SMS left. **Request SMS**". Never colour alone.
- Actions: **Request SMS** (primary when balance is 0, otherwise outline).

## Compose: the cost must be visible before Send

Layout at 360 px, one column, in this order:
1. **Message**: one box, the **Subject** on top (starting with the school's name), a line, then the body (2026-12-17); sent as one text, the subject as its first line. With a character counter and the segment count ("148 / 160 · 1 SMS each"); `multi-part-warning` when > 1 part, in warning tone with words. (At the top since 2026-12-16, at the user's request; it was second.)
2. **Recipients** (who: class / enrolment filters, "Not enrolled" option as now) → live count "212 parents".
3. **Cost summary card, sticky at the bottom on mobile** (above the Send button):
   - "212 parents × 1 SMS = **212 SMS**"
   - "Balance after sending: **128 SMS**" (danger tone + "Not enough SMS" if negative; Send disabled with the reason shown next to it).
   - Recipients without a usable Parent 1 phone: "6 parents skipped (no usable phone). **See who**".
4. **Send** (primary). Confirmation step restates: recipients, SMS per message, total, balance after. Button reads "Send 212 SMS".

Nothing in the cost arithmetic changes; the page only shows the values `compose-broadcast.tsx` already computes (`segments`, `billed`, recipients).

## History and delivery report

- History list: date (DD/MM/YYYY HH:mm), first line of the message, recipients, totals by status (Delivered / Accepted / Sending / Failed) as small badges with counts.
- Delivery report: summary bar first (counts per status, each a filter), then the per-guardian list (card on mobile: parent name · student · phone · status badge · reason if failed). **Check delivery** and **Retry failed** as visible buttons with counts ("Retry 4 failed").
- Status words exactly from `SMS_STATUS_LABELS`. Accepted ≠ arrived: add the existing explanation as help text ("Accepted: the provider took it; delivery not confirmed yet").

## Overrides to MASTER

| MASTER rule | Here instead | Why |
| --- | --- | --- |
| Primary button label is a short verb | Send button includes the SMS count ("Send 212 SMS") | Cost confirmation at the point of action. |

## States

- Messaging switched off for the school: unchanged behaviour (feature hidden / 404).
- No broadcasts yet: "No messages sent yet. **New message**".
- Failed discipline texts block (`failed-notices`): danger-soft callout with count and **Text all again**.
