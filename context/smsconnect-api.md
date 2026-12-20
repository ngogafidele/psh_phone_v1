# SMS Connect API Reference

SMS Connect Rwanda (smsconnect.tech, "Powered by CK SOFTWARE INDUSTRY") is a
Rwandan SMS provider being considered as a **second provider**, so a System
Monitor could switch to it when SwiftQom has trouble (asked about 2026-11-02,
after SwiftQom's gateway failed with `UPSTREAM_STATUS_503: {"error":"token
storage unavailable"}`). **Nothing in the code uses it yet.** This file keeps a
copy of their published API documentation, as captured on 2026-11-02 from
https://smsconnect.tech/docs, `/faq` and `/pricing`.

The vendor text is kept as published, including its mistakes. It was captured
through a fetch tool that returns the page as text, not the raw HTML, so it is
faithful in wording but not guaranteed byte-identical; "Copy" buttons and
navigation were left out. Anything added here is marked **[Note]** or lives in
the Live API and Integration Notes sections.

---

## Live API (probed 2026-11-02)

Established with a real trial key (`.env`: `SMSCONNECT_API_KEY`,
`SMSCONNECT_API_SECRET`), using only reads, `GET` requests to find routes
(Laravel answers 405 for a route that exists under another method), and one
send with an empty body, which fails validation. **No SMS was sent by the
probe.** The account already held three test texts the user sent from the
dashboard that day, which show what a real send looks like. This supersedes
the vendor pages below wherever they disagree.

| | Live behaviour |
| --- | --- |
| Base URL | `https://smsconnect.tech/api/v1`, as documented |
| Auth | **Both** `Authorization: Bearer <key>` and `X-API-SECRET: <secret>`, as documented. The key is `sms_` + 24 characters; the secret is 32. The dashboard shows only the key; the user had both. |
| Missing key or secret | HTTP 401 `{"success":false,"message":"Missing API credentials"}` |
| Wrong secret | HTTP 401 `{"success":false,"message":"Invalid API secret"}` |
| Validation | HTTP 422 `{"success":false,"message":"Validation failed. See docs: …","errors":{"recipient":["The recipient field is required."],"message":["The message field is required."]},"documentation":"…"}` |
| Unknown route | HTTP 404 with Laravel's **full debug output**: exception class, server file paths, stack trace. Their production runs with `APP_DEBUG` on. |
| Rate limit | Headers `x-ratelimit-limit: 60`, `x-ratelimit-remaining` — **60 a minute** on the trial, not the documented 100 |

### Routes that exist

- `POST /sms/send` (`GET` answers 405 "Supported methods: POST"). Only
  `recipient` and `message` are required. **The success reply is not yet
  observed** — the probe sent nothing.
- `GET /sms/history` — works, paged (`current_page`, `total`, `per_page`,
  `last_page`, `data`).
- `GET /sms/{id}/status` — works. Unknown id: HTTP 404
  `{"success":false,"message":"SMS not found. See docs: …","documentation":"…"}`.
- `POST /login` (`GET` answers 405).

### Routes that do not exist

`GET /user`, `/sms/cost` and `/sms/statistics` are documented but answer 404
(no route). There is no way to read the wallet balance or the price except
from a send reply. Also absent: `/me`, `/balance`, `/wallet`, and everything
under `/api/` without `v1`.

### What a sent text really looks like

From the three dashboard texts (2026-11-02), in `/sms/history`:

```json
{
  "id": 1555,
  "user_id": 154,
  "sms_campaign_id": null,
  "recipient_phone": "25078755XXXX",
  "message": "Third test sms\n\nSent Via https://smsconnect.tech/",
  "original_message": "Third test sms",
  "include_link": 1,
  "sender_id": "PindoTest",
  "status": "delivered",
  "message_id": null,
  "batch_id": null,
  "cost": "10.00",
  "error_message": null,
  "sent_at": "2026-11-02T17:37:15.000000Z",
  "delivered_at": null,
  "created_at": "2026-11-02T17:37:14.000000Z",
  "updated_at": "2026-11-02T17:37:15.000000Z",
  "recipient_type": "manual",
  "metadata": "{\"recipient_option\":\"manual\",\"sms_parts\":1,\"message_length\":49,\"total_recipients\":1,\"original_message\":\"Third test sms\",\"url_appended\":\"https:\\/\\/smsconnect.tech\\/\",\"recipient_names\":[\"Manual Entry\"]}",
  "brand_url": "https://smsconnect.tech",
  "docs_url": "https://smsconnect.tech/docs",
  "has_branding": false,
  "branding_footer": "Sent Via https://smsconnect.tech/",
  "formatted_cost": "10 RWF"
}
```

(The phone's last digits are masked here.) `/sms/{id}/status` answers a
shorter object: `id`, `recipient`, `message`, `original_message`, `status`,
`cost`, `created_at`, `sent_at`, `recipient_type`, `has_branding`,
`branding_footer`, `brand`, `documentation` — no `delivered_at`.

What that shows:

- **The brand line is `"\n\nSent Via https://smsconnect.tech/"`** (35
  characters), not the documented `Powered by SMSConnect: …`. It was added to
  all three texts although each says `has_branding: false`; `include_link: 1`
  looks like the switch for it. Whether a send can set `include_link` to 0 is
  **untested** (it needs a real send).
- **`sms_parts` and `message_length` are recorded** (49 = 14 + 35), which
  suggests long texts are split and counted in parts rather than refused.
  Untested.
- **"delivered" one second after sending, with `delivered_at` null.** Their
  `delivered` probably means accepted upstream, not a handset delivery
  report. Treat it as our `SENT` until a failed text shows otherwise.
- **The sender was `PindoTest`**: Pindo's test sender ID. SMS Connect appears
  to resell **Pindo** (another Rwandan SMS gateway), so it is independent of
  SwiftQom — good for a backup — but with one more company in the path.
- `cost` is a string (`"10.00"`). The message id to keep is `id` (integer);
  `message_id` is null.
- The recipient was stored as sent: `2507…`, `+2507…` and `07…` were all
  accepted.

### Real sends (2026-11-02, with the user's go-ahead)

Six requests to the user's own phone, ids 1556–1560 plus one refused; 50 RWF
of the trial balance spent (1,000 → 950 … 920).

| Test | Result |
| --- | --- |
| 1. Short text | HTTP 200 `{"success":true,"message":"SMS sent successfully. …","data":{"message_id":1556,"status":"sent","cost":10,"balance":"960.00","brand":"…","documentation":"…"}}`. `message_id` (integer) works with `/sms/{id}/status`. `balance` is a string, `cost` a number here and a string (`"10.00"`) in status and history. |
| 2. `include_link: false` | Sent **with** the brand line. Ignored. |
| 3. `include_link: 0`, `branding`, `has_branding`, `add_link`, `append_link` all false | Sent **with** the brand line. **Branding cannot be switched off from the API.** |
| 4. Exactly 160 characters | Accepted, charged 10, but **our text was cut to 123 characters** so that text + `"\n\nSent Via https://smsconnect.tech/"` is 160. Cut silently, mid-word. |
| 5. 161 characters | HTTP 422 `"The message field must not be greater than 160 characters."` Not sent. |
| 6. 300 characters | HTTP 422, the same. **No multi-part texts.** |
| 7. Kinyarwanda with `…` | Accepted, 10 RWF; the `…` was passed on as is (101 characters with the brand). Pindo reported `item_count: 1`. The phone showed `...` (three dots): folded to GSM-7 on the way. |
| 8. `250700000000` | HTTP **500** `{"success":false,"message":"Failed to send SMS: to Wrong phone number format. …","documentation":"…","support_url":"…"}`. Refused synchronously; no balance shown. |

Every status stayed `sent` after 30 seconds (the dashboard texts said
`delivered`). History's `metadata` holds Pindo's reply, confirming the
reseller:

```json
"provider_response": {
  "item_count": 1,
  "item_price": 0.01,
  "report_id": "eb50dc96-…",
  "self_url": "http://api.pindo.io/v1/sms/out_sms_01M6ER6HCZEPJA0YT7XK41XJ3W",
  "sms_id": "out_sms_01M6ER6HCZEPJA0YT7XK41XJ3W",
  "status": "sent",
  "to": "<phone>",
  "total_cost": 0.01
}
```

### On the phone (the user's screenshots, MTN, 2026-11-02)

All five texts arrived, from **`PindoTest`**, marked "Sender can't accept
replies". Each ended with **two** footers, not one:

```text
PSH test 3: branding off?

Sent Via https://smsconnect.tech/

SMS powered by Pindo
```

- `"\n\nSMS powered by Pindo"` is added by Pindo after SMS Connect, so it is in
  none of SMS Connect's replies. It is most likely Pindo's mark on its shared
  test sender, and may go with an approved sender ID; unconfirmed.
- The phone (Google Messages) turned the link into a **preview card**,
  "SMS Connect Rwanda — Enterprise Bulk SMS Platform", so every text would
  carry an advert for them.
- Test 4 arrived cut exactly as stored (`…abcdefghijab`), then both footers.

### Verdict (2026-11-02)

**Not usable for texts to parents as it stands.** The brand line is forced, it
eats 37 of 160 characters, and a text that does not fit is **cut without
warning** (our standard discipline notice is built to 160 with its `Tel:` line,
so the end — the number — would be lost). Anything over 160 is refused, so
broadcasts, edited notices and corrected notices over one SMS could not be
sent. Only a plan without branding and with multi-part texts would change this:
ask SMS Connect. **Pindo itself** (api.pindo.io), which SMS Connect resells,
is the obvious alternative backup to evaluate.

Not probed: `sender_id` set to a name not approved on the account.

---

## Integration Notes

### Blocking issues for a school app

- **Forced branding.** The docs say every SMS gets
  `"\n\nPowered by SMSConnect: https://smsconnect.tech"` (about 50 characters)
  appended "and complies with our terms of service". Live, it is
  `"\n\nSent Via https://smsconnect.tech/"` (35 characters), and an
  `include_link` field suggests it may be switchable (see Live API, untested).
  If not, every text to a parent would advertise SMS Connect with a link.
- **160 characters, brand included.** `message` is "max 160 characters", and
  "the system ensures the total message stays within 160 characters", which
  leaves about 110 for our words. Our discipline notice uses all 160 with its
  `Tel:` line today (`composeGuardianNotice`), so its points could be cut.
- **No multi-part messages documented.** Broadcasts (up to 3 SMS), edited
  notices (up to 3) and corrected discipline notices (up to 2) all go past 160.
  As documented, they could not be sent.
- **A link in every text.** MTN's bulk-SMS firewall already blocked one of our
  texts that held a link (`localhost`, see `swiftqom-api.md`). Whether MTN
  passes `https://smsconnect.tech` is untested.

Ask SMS Connect, before any code: can the brand line be removed (paid or
business plan); are texts over 160 characters split into 153-character parts,
and how is each billed; how they count GSM-7 and Unicode; how the monthly plans
relate to the 10 RWF wallet charge; and whether a school-name sender ID is
approved on both MTN and Airtel.

### Conflicts within the docs

- `api_secret`: the Security Note says it "is only returned once", but the
  login example returns `api_secret` on every login.
- Recipient format: Send SMS accepts `2507XXXXXXXX` or `07XXXXXXXX`; Bulk and
  Schedule document only `2507XXXXXXXX`. Send `2507XXXXXXXX` everywhere.
- Scheduling: Send SMS and Bulk call the field `schedule_at`; Schedule SMS
  calls it `scheduled_at`.
- Insufficient balance is a `400`, though the error list says 400 is
  "Validation failed" and 422 is "Validation errors".
- Billing: the API deducts 10 RWF per SMS from a wallet; the pricing page sells
  monthly allotments of SMS credits (5,000 / 50,000), with no currency shown.
- Payment: the main FAQ says MTN MoMo and Airtel Money; the pricing FAQ says
  MTN MoMo only.

### Still undocumented

- Delivery-report callbacks or webhooks: none. Polling
  `GET /api/v1/sms/{id}/status` is the only way, as with SwiftQom.
- The full list of statuses the status endpoint returns (the history filter
  lists `pending`, `sending`, `sent`, `delivered`, `failed`), and whether a
  failure carries a reason.
- Per-recipient message ids for Bulk: only totals and a `batch_id`, and no way
  to look a batch up.
- The `errors` field's shape on a 422.
- Rate-limit headers, idempotency keys, timeouts.
- A default sender ID when `sender_id` is omitted.
- GSM-7 vs Unicode, 153-character parts, multi-part billing.
- Key expiry; how keys are revoked or rotated.

### Implications for this codebase

If it is built, it is a second driver beside `lib/messaging/swiftqom.ts`,
behind the same `SmsProvider` boundary (`lib/messaging/provider.ts`):

- `send` → `POST /api/v1/sms/send`, one recipient a request, `recipient` as
  `2507XXXXXXXX` (`normaliseRwandanPhone` gives `+2507…`; drop the `+`).
  `data.message_id` is an **integer**; store it as text in `providerMessageId`.
- `checkDelivery` → `GET /api/v1/sms/{id}/status`, mapping `data.status`
  through `toDeliveryState`. `pending`/`sending`/`sent` stay our `SENT`.
- Don't use Bulk: it returns no per-recipient ids, so delivery could not be
  checked per parent. Our broadcasts already send one request per number
  (`lib/messaging/broadcast.ts`).
- Two headers: `Authorization: Bearer <key>` and `X-API-SECRET: <secret>`, so
  two `.env` values.
- **Each `SmsMessage` must record which provider sent it** (a migration),
  so the Check button, Check all and the delivery sweep ask the provider that
  has the message, not whichever is active after a switch.
- `creditsCharged` is our own wallet's count (`creditsFor`), independent of
  their `cost`; if they split long texts differently, what a school is charged
  and what we pay would differ.
- Rate limit: 100 requests a minute on the free plan, per key, against
  SwiftQom's 1,000 an hour. The sweep's 8 a minute fits either.

---

## Vendor Documentation

### 1. Introduction

**API Documentation — Build with SMS Connect**

Our REST API makes it easy to integrate SMS into your application. All
endpoints are versioned and secured with API keys.

Contents, as listed on the page:

- Getting Started: Authentication, Base URL, Rate Limits, Error Handling
- SMS Endpoints: Send SMS, Send Bulk SMS, Schedule SMS, SMS History, Check
  Status, Statistics, SMS Cost
- Auth Endpoints: Register, Login, Logout, Get User

---

### 2. Authentication

All API requests require API Key + Secret authentication.

Authentication flow:

1. **Create an account** — Register via `/api/v1/register` or sign up on the
   website
2. **Log in** — Use `/api/v1/login` to get your API credentials
3. **Generate API Keys** — Manage keys from **Dashboard → API Keys**
4. **Authenticate requests** — Send both `Authorization` and `X-API-SECRET`
   headers

Required headers for protected endpoints:

```http
Authorization: Bearer sms_abc123def456 // Your API Key
X-API-SECRET: your_secret_key_here // Your API Secret
Content-Type: application/json
Accept: application/json
```

**Important:** Both headers are required for every protected endpoint. If
either is missing or invalid, you will receive a `401 Unauthorized` response.

**Branding:** Every SMS automatically includes the brand link
`https://smsconnect.tech` at the end of the message. This helps promote your
brand and complies with our terms of service.

#### Register

```http
POST /api/v1/register
```

Public. Register a new user account.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `first_name` | string | Yes | User's first name |
| `last_name` | string | Yes | User's last name |
| `email` | string | Yes | Valid email address (unique) |
| `password` | string | Yes | Minimum 8 characters |
| `password_confirmation` | string | Yes | Must match password |
| `phone` | string | No | Phone number (optional) |

Request body:

```json
{
  "first_name": "John",
  "last_name": "Doe",
  "email": "john@example.com",
  "password": "password123",
  "password_confirmation": "password123",
  "phone": "250788123456"
}
```

201 response:

```json
{
  "success": true,
  "message": "User registered successfully",
  "data": {
    "user": {
      "id": 1,
      "first_name": "John",
      "last_name": "Doe",
      "email": "john@example.com",
      "phone": "250788123456"
    }
  }
}
```

#### Login

```http
POST /api/v1/login
```

Public. Login and get your API credentials.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `email` | string | Yes | Registered email address |
| `password` | string | Yes | Account password |

Request body:

```json
{
  "email": "john@example.com",
  "password": "password123"
}
```

200 response:

```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "user": {
      "id": 1,
      "first_name": "John",
      "last_name": "Doe",
      "email": "john@example.com",
      "phone": "250788123456"
    },
    "api_key": "sms_xxxxxxxxxxxxxxxxx",
    "api_secret": "your_secret_key_here",
    "wallet_balance": 5000
  }
}
```

**Security Note:** Your `api_secret` is only returned once. Store it securely.
If you lose it, regenerate a new key from the Dashboard.

**[Note]** The example above returns `api_secret` on login, which contradicts
"only returned once".

#### Logout

```http
POST /api/v1/logout
```

Auth required. Logout and invalidate token.

```http
// Required headers
Authorization: Bearer your_api_key
X-API-SECRET: your_secret_key
```

200 response:

```json
{
  "success": true,
  "message": "Logged out successfully"
}
```

#### Get User

```http
GET /api/v1/user
```

Auth required. Get authenticated user details.

```http
// Required headers
Authorization: Bearer your_api_key
X-API-SECRET: your_secret_key
```

200 response:

```json
{
  "success": true,
  "data": {
    "id": 1,
    "first_name": "John",
    "last_name": "Doe",
    "email": "john@example.com",
    "phone": "250788123456",
    "role": "user",
    "wallet": {
      "balance": 5000,
      "currency": "RWF"
    }
  }
}
```

**[Note]** There is no separate balance endpoint; the balance is here, in the
login reply, and in every send reply (`data.balance`).

---

### 3. Base URL

All API endpoints are relative to the base URL below.

**Base URL:** `https://smsconnect.tech/api/v1`

Full API documentation available at: https://smsconnect.tech/docs

Brand URL: https://smsconnect.tech

---

### 4. Rate Limits

API request limits based on your plan:

- Free Plan: 100 requests / minute
- Business Plan: 1,000 requests / minute
- Enterprise Plan: 10,000 requests / minute — custom limits available

Rate limits are enforced per API key. Check your plan limits in the dashboard.

---

### 5. Error Handling

All errors return a JSON body with a consistent shape:

```json
{
  "success": false,
  "message": "Insufficient balance",
  "errors": null,
  "documentation": "https://smsconnect.tech/docs",
  "support_url": "https://smsconnect.tech/support"
}
```

- **400** Bad Request — Validation failed
- **401** Unauthorized — Invalid API credentials
- **403** Forbidden — Permission denied
- **404** Not Found — Resource not found
- **422** Unprocessable Entity — Validation errors
- **429** Too Many Requests — Rate limit exceeded
- **500** Internal Server Error — Something went wrong

---

### 6. Send SMS

Send and manage SMS messages with automatic branding.

```http
POST /api/v1/sms/send
```

Auth required. Send a single SMS to one recipient. **Cost: 10 RWF per SMS**.
Automatically includes brand link.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `recipient` | string | Yes | Phone number — format: `2507XXXXXXXX` or `07XXXXXXXX` |
| `message` | string | Yes | SMS content (max 160 characters). Brand link auto-appended. |
| `sender_id` | string | No | Custom sender ID (max 11 characters) |
| `schedule_at` | datetime | No | Schedule delivery — format: `Y-m-d H:i:s` |
| `recipient_type` | string | No | `contact` · `group` · `manual` (default: contact) |

**Wallet Requirement:** Every SMS costs **10 RWF** and deducts funds from your
wallet. If your balance is insufficient, the request will fail with
`400 Insufficient balance`.

**Branding:** Each message automatically includes
`"\n\nPowered by SMSConnect: https://smsconnect.tech"` at the end. The system
ensures the total message stays within 160 characters.

Request:

```http
// Headers
Authorization: Bearer sms_abc123def456
X-API-SECRET: your_secret_key_here
Content-Type: application/json
```

```json
{
  "recipient": "250788123456",
  "message": "Your order has been confirmed!",
  "sender_id": "MYCOMPANY"
}
```

200 response with branded message. Actual message sent:
`"Your order has been confirmed!\n\nPowered by SMSConnect: https://smsconnect.tech"`

```json
{
  "success": true,
  "message": "SMS sent successfully. Full API docs: https://smsconnect.tech/docs",
  "data": {
    "message_id": 123,
    "status": "sent",
    "cost": 10,
    "balance": 4990,
    "brand": "https://smsconnect.tech",
    "documentation": "https://smsconnect.tech/docs"
  }
}
```

---

### 7. Send Bulk SMS

```http
POST /api/v1/sms/bulk
```

Auth required. Send SMS to multiple recipients at once. **Cost: 10 RWF per
SMS**. Max 1000 recipients per request.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `recipients` | array | Yes | Array of phone numbers (max 1000) |
| `recipients.*` | string | Yes | Phone number — format: `2507XXXXXXXX` |
| `message` | string | Yes | SMS content (max 160 characters) |
| `sender_id` | string | No | Custom sender ID (max 11 characters) |
| `schedule_at` | datetime | No | Schedule delivery — format: `Y-m-d H:i:s` |
| `recipient_type` | string | No | `contact` · `group` · `manual` |

Request body:

```json
{
  "recipients": [
    "250788123456",
    "250788654321",
    "250788999888"
  ],
  "message": "Promotional message from our company!",
  "sender_id": "MYCOMPANY"
}
```

200 response:

```json
{
  "success": true,
  "message": "Bulk SMS sent successfully. Full API docs: https://smsconnect.tech/docs",
  "data": {
    "total": 3,
    "sent": 3,
    "failed": 0,
    "cost": 30,
    "balance": 4960,
    "batch_id": "BATCH20240115ABC123",
    "brand": "https://smsconnect.tech",
    "documentation": "https://smsconnect.tech/docs"
  }
}
```

**[Note]** No message id per recipient, and no endpoint takes a `batch_id`.

---

### 8. Schedule SMS

```http
POST /api/v1/sms/schedule
```

Auth required. Schedule an SMS for future delivery. Funds are reserved until
delivery.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `recipient` | string | Yes | Phone number — format: `2507XXXXXXXX` |
| `message` | string | Yes | SMS content (max 160 characters) |
| `scheduled_at` | datetime | Yes | Schedule delivery — format: `Y-m-d H:i:s` (must be in future) |
| `sender_id` | string | No | Custom sender ID (max 11 characters) |
| `recipient_type` | string | No | `contact` · `group` · `manual` |

Request body:

```json
{
  "recipient": "250788123456",
  "message": "Reminder: Meeting tomorrow at 10 AM",
  "scheduled_at": "2026-07-09 09:00:00",
  "sender_id": "MYCOMPANY"
}
```

200 response:

```json
{
  "success": true,
  "message": "SMS scheduled successfully. Full API docs: https://smsconnect.tech/docs",
  "data": {
    "message_id": 124,
    "status": "pending",
    "scheduled_at": "2026-07-09 09:00:00",
    "cost": 10,
    "balance": 4980,
    "brand": "https://smsconnect.tech",
    "documentation": "https://smsconnect.tech/docs"
  }
}
```

---

### 9. SMS History

```http
GET /api/v1/sms/history
```

Auth required. Get SMS history with optional filters — only your messages are
returned.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `status` | string | No | `pending` · `sending` · `sent` · `delivered` · `failed` |
| `start_date` | date | No | Filter from date — format: `Y-m-d` |
| `end_date` | date | No | Filter to date — format: `Y-m-d` |
| `recipient_type` | string | No | `contact` · `group` · `manual` |
| `page` | integer | No | Page number (default: 1) |
| `per_page` | integer | No | Items per page (default: 20, max: 100) |

Query parameters: `?status=sent&per_page=10`

200 response:

```json
{
  "success": true,
  "message": "SMS history retrieved successfully. Full API docs: https://smsconnect.tech/docs",
  "data": {
    "current_page": 1,
    "data": [
      {
        "id": 123,
        "recipient": "250788123456",
        "message": "Your order has been confirmed!\n\nPowered by SMSConnect: https://smsconnect.tech",
        "original_message": "Your order has been confirmed!",
        "status": "sent",
        "cost": 10,
        "has_branding": true,
        "created_at": "2024-01-15T14:30:00.000000Z"
      }
    ],
    "total": 50,
    "brand": "https://smsconnect.tech",
    "documentation": "https://smsconnect.tech/docs"
  }
}
```

---

### 10. Check Status

```http
GET /api/v1/sms/{id}/status
```

Auth required. Check the delivery status of a specific SMS — only your
messages.

200 response:

```json
{
  "success": true,
  "message": "SMS status retrieved successfully. Full API docs: https://smsconnect.tech/docs",
  "data": {
    "id": 123,
    "recipient": "250788123456",
    "message": "Your order has been confirmed!\n\nPowered by SMSConnect: https://smsconnect.tech",
    "original_message": "Your order has been confirmed!",
    "status": "delivered",
    "cost": 10,
    "has_branding": true,
    "created_at": "2024-01-15T14:30:00.000000Z",
    "delivered_at": "2024-01-15T14:30:05.000000Z",
    "brand": "https://smsconnect.tech",
    "documentation": "https://smsconnect.tech/docs"
  }
}
```

**[Note]** No failure reason field is shown, and no status list is given here;
the history filter's list is the only one.

---

### 11. Statistics

```http
GET /api/v1/sms/statistics
```

Auth required. Get aggregated SMS statistics for your account.

200 response:

```json
{
  "success": true,
  "message": "SMS statistics retrieved successfully. Full API docs: https://smsconnect.tech/docs",
  "data": {
    "total": 150,
    "sent": 10,
    "delivered": 135,
    "failed": 5,
    "pending": 0,
    "sending": 0,
    "total_cost": 1500,
    "cost_per_sms": 10,
    "last_30_days": 45,
    "by_recipient_type": {
      "contact": 120,
      "group": 25,
      "manual": 5
    },
    "brand": "https://smsconnect.tech",
    "documentation": "https://smsconnect.tech/docs"
  }
}
```

---

### 12. SMS Cost

```http
GET /api/v1/sms/cost
```

Auth required. Get the current cost per SMS.

200 response:

```json
{
  "success": true,
  "data": {
    "cost_per_sms": 10,
    "currency": "RWF",
    "brand": "https://smsconnect.tech",
    "documentation": "https://smsconnect.tech/docs"
  }
}
```

---

### 13. FAQ (smsconnect.tech/faq)

**How do I get a sender ID?** You can request a sender ID from your dashboard.
We'll review your request and approve it within 24 hours. You'll need to
provide business verification documents.

**What is the delivery time?** Most messages are delivered in under a second.
Our average delivery time is 0.8 seconds, making us the fastest SMS provider in
Rwanda.

**What is SMS Connect Rwanda?** SMS Connect Rwanda is the leading enterprise
SMS and voice communication platform in Rwanda. We provide direct carrier
connections to MTN and Airtel for reliable, sub-second message delivery.

**Do you support international SMS?** Yes, we support international SMS
delivery to over 200 countries. Contact our sales team for international
routing pricing.

**How much does it cost?** Each SMS costs 10 RWF for both MTN and Airtel
routes. We offer volume discounts for large-scale senders. Check our pricing
page for more details.

**What payment methods do you accept?** We accept credit/debit cards, bank
transfers, and mobile money via MTN MoMo and Airtel Money.

**Is there a free trial?** Yes, we offer a free trial with 100 SMS credits when
you sign up. No credit card required.

**How do I get started?** Simply sign up for an account, add credits to your
wallet, and start sending SMS. You can use our web dashboard or integrate our
API.

---

### 14. Pricing (smsconnect.tech/pricing)

Simple, Transparent Pricing. Choose the plan that fits your business. All plans
include direct carrier routing.

| Plan | For | Price | Includes |
| --- | --- | --- | --- |
| Starter | Small businesses & startups | 5,000 SMS credits / month | Direct carrier routing, basic analytics, email support, API access |
| Business ("Most Popular") | Growing companies | 50,000 SMS credits / month | Priority carrier routing, advanced analytics, priority 24/7 support, full API access, dedicated account manager |
| Enterprise | Large organizations | Custom, unlimited SMS credits | Dedicated carrier routing, custom analytics suite, dedicated account manager, SLA guarantee, custom integrations |

**[Note]** No currency is shown beside the plan prices.

Add-ons: Premium Analytics ("Advanced insights, custom reports, and predictive
analytics", +50% / month); Advanced Security ("End-to-end encryption, IP
whitelisting, and SSO", +30% / month); International Routing ("Global SMS
delivery to 200+ countries", +25% / month).

Pricing FAQ: you can start sending within minutes of signing up; custom pricing
for high-volume senders; a free trial with 100 SMS credits; "We accept all
major credit cards, bank transfers, and mobile money via MTN MoMo."
