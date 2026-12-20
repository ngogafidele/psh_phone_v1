# Pindo API Reference

Pindo (pindo.io, docs at docs.pindo.ai) is a Rwandan SMS gateway being
considered as a **second provider**, so a System Monitor could switch to it
when SwiftQom has trouble. It was picked after SMS Connect was ruled out
(`smsconnect-api.md`, Verdict): SMS Connect resells Pindo, so Pindo directly
gives the same route without SMS Connect's forced branding and 160-character
cap. **Built 2026-11-03** as a second driver, `lib/messaging/pindo.ts`, chosen
by a System Monitor on `/system`; delivery reports arrive at
`app/api/webhooks/pindo/[secret]/route.ts`. How it fits is in
`architecture.md` (Messaging, "Two providers, switched by hand").

This file records Pindo's published docs as read on 2026-11-02 and what the
live API showed. The live findings win wherever they disagree with the docs.
Anything added by us is marked **[Note]** or lives in the Live API and
Integration Notes sections.

---

## Live API (probed 2026-11-02)

With the user's own token (`.env`: `PINDO_API_TOKEN`, 255 characters). Reads
first, then real sends with the user's go-ahead (Real sends, below).

| | Live behaviour |
| --- | --- |
| Base URL | `https://api.pindo.io/v1`, as documented |
| Auth | `Authorization: Bearer <token>` works |
| `GET /sms/inbounds?page=1&per_page=1` | HTTP 200, `{"inbound_sms": [], "pages": {…, "pages": 0, "total": null}}` |
| `GET /sms/` | HTTP 405 `{"error": "405 Method Not Allowed: …", "message": "method is not allowed", "status": 405}`: the route exists for `POST` only. **No list of sent texts.** |
| `GET /sms/{sms_id}` | **Works for our own texts** (undocumented; see Real sends). For an `sms_id` from another account (one SMS Connect sent, seen in its history) it answers HTTP 403 `{"error": "403 Forbidden: <account email> does not have read access to <filtered>", "message": "forbidden access", "status": 403}`. |
| `GET /sms?…`, `/users/me`, `/user`, `/me`, `/wallet(s)`, `/balance`, `/accounts/me`, `/organizations` | HTTP 404. Two error shapes: Pindo's own `{"error", "message": "invalid resource URI", "status": 404}`, and a gateway's `{"code":404,"data":null,"error":{"details":"Requested resource not found by the Junction",…},"status":"fail"}` |

- **No balance endpoint.** The balance is only in each send reply
  (`remaining_balance`) and in the dashboard.
- **Error bodies have `error`, `message` and `status`**, with `status` equal
  to the HTTP code. The 403 message contains the account's **email address**:
  never show a provider error to school staff as is.

### Seen through SMS Connect (same day)

SMS Connect's history held Pindo's reply for each text it sent
(`smsconnect-api.md`, Real sends):

- `item_price: 0.01`, `total_cost: 0.01` for a one-part text. Pindo's docs show
  `0.006`. The price may depend on the account or the sender.
- Texts from `PindoTest` arrived on an MTN phone ending in
  `"\n\nSMS powered by Pindo"` and marked "Sender can't accept replies". The
  docs never mention this footer, and **our own sends from `PindoTest` had
  none** (On the phone, below): it belongs to SMS Connect's account.
- A `…` reached the phone as `...` (folded to GSM-7), with `item_count: 1`.

### Real sends (2026-11-02, with the user's go-ahead)

Five requests from `PindoTest` at 21:57 UTC, four to the user's MTN phone and
one to an invalid number. $0.06 spent ($5.00 → $4.94).

| Test | Result |
| --- | --- |
| 1. Short text (29 characters) | HTTP 201, `item_count: 1`, **`item_price: 0.01`**, `total_cost: 0.01` |
| 2. 300 characters | HTTP 201, `item_count: 2`, $0.02. Stored whole and **arrived whole as one message** on the phone. |
| 3. Kinyarwanda with `…` and `â` (69 characters) | HTTP 201, `item_count: 2`. Pindo stored `…` as `...`; the `â` made it Unicode (70 characters a part), hence 2. Arrived with `â` intact. |
| 4. Link to `https://primeschoolhub.com` | HTTP 201, 1 segment. **Arrived**: MTN passed the link (the phone offered a preview). |
| 5. `+250700000000` | HTTP **409** `{"error":"to Wrong phone number format","message":"to Wrong phone number format","status":409}`. Not charged. |

The send reply is as documented except the price ($0.01, not $0.006) and
`remaining_balance`, which carries float noise (`4.970000000000001`): round
it.

`GET /sms/{sms_id}` answers HTTP 200 with the full record:

```json
{
  "account_id": "user_…",
  "active": true,
  "connection_type": "transaction",
  "created_at": "2026-11-02T21:57:41.744448",
  "dlvrd": null,
  "donedate": null,
  "err": null,
  "external_ref": null,
  "id": "out_sms_01M6F499PS7HPN75JQVYKY7HTJ",
  "id_smsc": null,
  "language_id": null,
  "level": null,
  "org_id": "org_…",
  "report_id": "6d36cb18-d708-11f1-a8d0-5ea5c7cacd83",
  "retry_count": 0,
  "self_url": "http://api.pindo.io/v1/sms/out_sms_01M6F499PS7HPN75JQVYKY7HTJ",
  "sender": "PindoTest",
  "sms_item_count": 1,
  "status": "ACCEPTED",
  "sub": null,
  "subdate": null,
  "telco_id": "1",
  "template_id": null,
  "text": "PSH Pindo test 1: short text.",
  "to": "+250787554826",
  "wallet_charge_id": "trn_…"
}
```

- **`status` moved from `ACCEPTED` to `DELIVRD`** for all four: still
  `ACCEPTED` at 21:59 (about 90 seconds after sending), `DELIVRD` by 22:02.
  These are the DLR codes, uppercase, not the dashboard's "Delivered".
- `dlvrd`, `donedate`, `err`, `sub` and `subdate` stayed null even when
  delivered. What `err` holds on a failure is unknown.
- `telco_id: "1"` for MTN. Airtel's id is unknown.

### On the phone (the user's screenshot, MTN, 2026-11-03 local time)

All four arrived from **`PindoTest`**, marked "Sender can't accept replies",
over "MTN Rwandacell". **No footer on any of them**: the
`"\n\nSMS powered by Pindo"` seen on SMS Connect's texts was not added to ours,
so it was SMS Connect's account, not the test sender, that carried it.

### Verdict (2026-11-03)

**Usable as the backup provider.** No branding, texts over 160 characters are
split and arrive whole, links pass MTN, and delivery can be polled by id with
real handset reports. What remains is commercial and setup work, not
technical risk: a sender ID of our own (reviewed by Pindo), USD card billing,
and the price ($0.01 a segment, about 14–15 RWF).

### Still to test

- A text to an **Airtel** number (`telco_id`, delivery report).
- A **failed** delivery (switched-off phone): the status and what `err` holds.
- The send reply when the **balance runs out**.
- Our own **sender ID**, once approved.

---

## Integration Notes

### Compared with SwiftQom and SMS Connect

- **No documented branding**, and texts are billed per segment
  (`item_count`), so long texts are probably split rather than refused. Both
  were SMS Connect's blocking issues.
- **Real delivery reports** (`DELIVRD`, `UNDELIV`, `EXPIRED`, `REJECTED`),
  not just "accepted upstream".
- **Paid in USD by card only**, through the dashboard, minimum $5. Mobile
  money is not documented. The company would pay a foreign-currency card bill.
- **Sender ID** requested in the dashboard and reviewed by Pindo; no review
  time, cost or MTN/Airtel rules documented.

### Implications for this codebase

Written before it was built (2026-11-02); all of it was done on 2026-11-03,
except that the webhook was built as the main path, with polling as its
fallback. It is a second driver beside `lib/messaging/swiftqom.ts`, behind the
same `SmsProvider` boundary (`lib/messaging/provider.ts`):

- `send` → `POST /v1/sms/` with `to` in `+2507…` form (what
  `normaliseRwandanPhone` already returns), `text`, `sender`. One request a
  recipient; don't use Bulk (no per-recipient ids). Store `sms_id` (a string,
  `out_sms_…`) in `providerMessageId`.
- `checkDelivery` → `GET /v1/sms/{sms_id}` (confirmed live), reading
  `status`. Polling works as it does for SwiftQom, so **no webhook route is
  needed**. Allow a few minutes: `ACCEPTED` lasted over 90 seconds.
- **`toDeliveryState` does not know Pindo's DLR codes**: `DELIVRD`,
  `UNDELIV` and `ACCEPTED` would all map to `unknown`. Add them
  (`DELIVRD` → delivered; `UNDELIV`, `REJECTED`, `EXPIRED` → failed;
  `ACCEPTED` → sent).
- Our texts are folded to GSM-7 before sending (`toGsm7`), so Pindo's segment
  count should match `creditsFor`; test 3 was 2 parts only because of `â`.
- Errors carry `message` (409 for a bad number). Never show it to school staff
  as is: a 403 includes the account email.
- **Each `SmsMessage` must record which provider sent it** (a migration), so
  Check, Check all and the delivery sweep ask the provider that has the
  message, not whichever is active after a switch. (Same as SMS Connect.)
- `creditsCharged` stays our own count (`creditsFor` in
  `lib/messaging/broadcast.ts`); Pindo's `item_count` is what we pay for. If
  Pindo splits texts differently from `creditsFor`, the two differ.
- `item_price` and `total_cost` are in **USD**, unlike SwiftQom's RWF. Not
  stored: `/system/finances` holds costs entered by hand, in RWF, so a Pindo
  top-up is entered there like any other cost.
- Rate limits are not documented.

---

## Vendor Documentation (summary, 2026-11-02)

Read from docs.pindo.ai: `/docs/messaging/overview`, `/quickstart`,
`/send-sms`, `/bulk-sms`, `/reference`, `/responses`; `/docs/start/intro`,
`/authentication`, `/billing`, `/webhooks`; `/docs/platform/overview`,
`/billing`, `/sms-billing`, `/sms-config`, `/sms-status`, `/sms-history`.
Examples are copied as published, including their mistakes.

### Base URL and endpoints

`https://api.pindo.io`; "Messaging lives under /v1 and Voice AI under /ai."
The reference page lists only:

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/v1/sms/` | Send one SMS |
| POST | `/v1/sms/bulk` | Send to many |
| GET | `/v1/sms/inbounds` | List inbound texts (paged: `page`, `per_page`) |
| POST | `/v1/sms/verify` | Send a one-time code (`brand`, `number`) |
| POST | `/v1/sms/verify/check` | Check a code (no sample) |

No status lookup, history, balance, user, or cost endpoint is documented.

### Authentication

`Authorization: Bearer YOUR_ACCESS_TOKEN`. The token is copied from the
dashboard (profile icon → **Security**), not issued by the API. **Refresh**
on the same page makes a new one, and "the previous token is revoked
immediately." No expiry is documented. "Treat your token like a password."

### Send an SMS

`POST /v1/sms/`. Fields, all required strings: `to` ("Recipient in
international format, e.g. `+250781234567`"), `text`, `sender` ("The sender
ID shown to the recipient").

```bash
curl -X POST \
https://api.pindo.io/v1/sms/ \
-H 'Accept: */*' \
-H 'Authorization: Bearer your-token' \
-H 'Content-Type: application/json' \
-d '{
"to" : "+250781234567",
"text" : "Hello from Pindo",
"sender" : "PindoTest"
}'
```

`201 Created`:

```json
{
  "item_count": 1,
  "item_price": 0.006,
  "remaining_balance": 100.0,
  "report_id": "fa6bbae0-89bd-11f1-9725-3a2980e72df8",
  "self_url": "http://api.pindo.io/v1/sms/out_sms_01H7DJEJ1YZKTNT8EDXY2C7YG9",
  "sms_id": "out_sms_01H7DJEJ1YZKTNT8EDXY2C7YG9",
  "status": "sent",
  "to": "+250789385878",
  "total_cost": 0.006
}
```

`item_count` is "Number of message segments billed", `item_price` "Price per
segment", `total_cost` "Total charged for this request". **[Note]** The
reply's `to` differs from the request's; `report_id` and `self_url` are not
explained.

### Send bulk SMS

`POST /v1/sms/bulk` with `recipients` (array of `{"phonenumber", "name"}`),
`text` (may use `@contact.name`) and `sender`. `201 Created`:

```json
{
  "count": 1,
  "item_price": 0.006,
  "network": null,
  "remaining_balance": 100.0,
  "status": "sent",
  "total": 2,
  "total_cost": 0.012
}
```

**[Note]** The guide says it "returns one entry per recipient", but the
sample has no per-recipient ids, and `total: 2` does not match one recipient.

### Response codes

| Code | Meaning |
| --- | --- |
| 201 | Successfully sent |
| 401 | "Unauthorized access. Check your token." |
| 404 | "Invalid resource URI." |
| 409 | "Number is from an unsupported country." |
| 409 | "Number is from an unsupported telco." |
| 409 | "Wrong phone number format." |

No error body is shown ("The body explains why").

### Delivery reports (webhooks)

Set under **SMS → Configurations** ("DLR SMS Webhook URL"). Statuses:
`ACCEPTED`, `EXPIRED`, `DELIVRD`, `UNDELIV`, `REJECTED`, `UNKNOWN`. Payload:

```json
{
  "sms_id": "out_sms_01H7DJEJ1YZKTNT8EDXY2C7YG9",
  "modified_at": "2026-06-10T09:04:31",
  "retries_count": 0,
  "status": "DELIVRD"
}
```

**[Note]** The send-sms page shows an older payload with a numeric `sms_id`
and `"modified_at": "24-07-2020, 23:35:32"`.

"Keep the server behind your webhook URL available. If it's down when an
event occurs, that notification is missed." No retries or signature are
documented for webhooks. Separately, each sender ID can have an "Outbound SMS
Webhook URL" (GET or POST, with optional headers) receiving `id`, `text`,
`sender`, `created_at`, `to` when a text is sent. Configurations also set
"Maximum SMS Retries" and "Retry Interval" (minutes) for delivery; defaults
not given.

The dashboard's Status Guide names: Delivered, Accepted, Sent ("Handed off
and waiting to be sent, not yet confirmed by the carrier"), Failed,
Undelivered, Expired ("After multiple attempts, the telco stopped trying"),
Rejected. It does not map these to the DLR codes.

### Sender IDs

Dashboard only: **SMS → Configurations → Add sender ID**. Fields: Sender ID
("11 characters max"), Country, optional Outbound SMS Webhook URL and
headers; agree to the "sender ID usage policies". "The ID is reviewed before
it goes live." One ID can be marked **Default**. The examples use
`PindoTest`, never described as a test sender.

### Billing

"Pindo is pay-as-you-go… prepaid balance (shown in the dashboard sidebar),
and each message draws from it at a per-segment price." Top-up: **Billing →
Add Credit**, by card, "Enter the amount in USD. The minimum top-up is `$5`."
"Your new balance is available immediately." Volume discounts show as a
`discount` field in the send reply (no rates given). Invoices export per
period from SMS → Billing.

- **Retries are billed.** SMS → Billing splits sent texts and billed segments
  into "Initial" and "Retries", so the "Maximum SMS Retries" setting costs
  money.
- **No low-balance alert from Pindo**: "Watch `remaining_balance` in
  responses to trigger low-balance alerts, and top up before it runs out to
  avoid failed sends."
- **Insufficient balance is not documented**: no code or body (the response
  codes list none).
- Not documented: free or trial credit, mobile money or bank transfer, a
  maximum top-up, prices for Rwanda or per network, receipts, refunds.

### Not documented

Message length, splitting, GSM-7 vs Unicode, part sizes; rate limits;
idempotency; error bodies; webhook signatures; a sandbox or test mode (every
send, including the docs' "Try it" playground, is live and charged);
MTN/Airtel rules, including links; sender-ID review time and cost.
