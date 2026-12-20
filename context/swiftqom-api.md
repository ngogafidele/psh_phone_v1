# SwiftQom API Reference

SwiftQom (Qonics Inc) is the bulk-SMS provider behind guardian notifications
(`lib/messaging/swiftqom.ts`). This file keeps a copy of their published API
documentation, as captured on 2026-09-24. **The published docs do not match
the live API** — read the Live API section first; it is what the code follows.

The vendor text is kept as published, including its mistakes. Only the
formatting was cleaned up: raw HTML styling leaked into the page, and HTTP
examples had lost their line breaks. Anything added here is marked
**[Note]** or lives in the Live API and Integration Notes sections.

---

## Live API (probed 2026-09-24)

Established by calling the service with a real key, using only read-only
calls and deliberately incomplete bodies, so nothing was sent. This
supersedes the vendor pages below wherever they disagree.

| | Live behaviour |
| --- | --- |
| Base URL | `https://swiftqom.io/api/dev/api/v1` |
| `api.swiftqom.com` | **Does not exist** (no DNS record). Every page that names it is wrong. |
| Auth | `x-api-key: {API_KEY}` only. `Authorization: Bearer` is rejected as an invalid key. |
| Bad or missing key | HTTP 400 `{"message":"Invalid API Key, not found","status":400,"trace_id":""}` (not 401) |
| Unknown route | HTTP 405 `{"message":"Method Not Allowed","status":405}` for any method (not 404) |
| Error shape | `{ message, status: <number>, trace_id }` |

### Endpoints that exist

`GET /sender_id` lists the account's sender IDs. An account with none answers
**204 No Content**, with no body.

`POST /send_sms` sends one SMS. Found from its validation errors (a Go
backend, struct `FormData`):

```json
{ "phone": "250788123456", "sender_id": "SCHOOL", "message": "..." }
```

- `phone`: required, one string, exactly 12 digits, **no `+`**. `+250…`,
  `07…` and `7…` all fail the length check. An array is rejected.
- `sender_id`: required, **no account default**, at least 3 characters
  (spaces allowed). `senderId` and `sender` are ignored.
- `message`: required.
- `recipients`, `schedule_time` and `callback_url` are not read.
- Out of credit: HTTP 400 `Not enough credit to send message to RW` (the
  destination country code). Seen on the first real send, 2026-09-24, with
  `sender_id` `SWIFTQOM` — which passed validation despite not being listed
  on the account.
- **Success reply: not yet observed.** The first real send will show it
  (`node scripts/check-swiftqom.mts --send <phone>`).

`POST /sms_status` looks one message up:

```json
{ "phone": "250788123456", "message_id": "<uuid>" }
```

- `message_id` must be a UUID, which is what message ids are.
- Unknown message: HTTP 404 `{"message":"Message not found","status":404,"trace_id":""}`.

### Endpoints that do not exist

All of these answer 405 (no route): `/balance`, `/sender-id`, `/sms`,
`/sms/send`, `/send-sms`, `/sms_send`, `/sms/bulk`, `/bulk_sms`. There is no
balance endpoint and no bulk endpoint on the live API.

---

## Integration Notes

### Two different APIs appear in the docs

**[Resolved by the Live API section above: A is live, B does not exist.]**
The pages describe two different conventions, and each one is internally
consistent:

| | A: "dev" API | B: documented API |
| --- | --- | --- |
| Host | `https://swiftqom.io/api/dev/api/v1` | `https://api.swiftqom.com/api/v1` |
| Auth | `x-api-key: {API_KEY}` (overview curl) | `Authorization: Bearer {API_KEY}` |
| Path style | `sender_id`, `sms_status` | `sender-id`, `sms/send`, `sms/status/{id}` |
| Top-level `status` | number (`200`) | string (`"success"` / `"error"`) |
| Appears in | overview curl, Get SMS Status URL and schema | the text of every endpoint page |

A looks like it was taken from a working system: a real-looking curl example
and a machine-generated schema. B looks written by hand from a template. The
send endpoint is documented only in B. **Before relying on either, check which
one is live with a real key:** call `GET /sender_id` on host A with
`x-api-key`, and `GET /sender-id` on host B with Bearer.

### Conflicts within the docs

- Send SMS path: the Authentication page says `POST /api/v1/send-sms`. The
  Send SMS page says `POST /api/v1/sms/send`. Several endpoint titles say
  `GET` for endpoints that are clearly `POST`.
- Get SMS Status gives three forms: title `GET`, URL `.../sms_status`, sample
  `POST /api/v1/sms/status/{message_id}`. Its JSON schema (`phone`, `country`,
  `error_message`, numeric `status`) doesn't match its prose (`recipient`,
  `sent_at`, `delivered_at`).
- Response envelopes vary. Balance puts fields at the top level. Sender ID,
  Send and Bulk wrap results in `data`.
- Status values are lowercase in JSON (`"approved"`, `"queued"`) and
  capitalised in prose. Compare them case-insensitively.
- Send SMS lists `sender_id` as required but says the default is used when it
  is omitted. Bulk calls it required. Send SMS's `schedule_time` description
  is copied from `sender_id`; the Bulk page has the correct one.

### Still undocumented

- Delivery-report callback (`callback_url`) payload, and whether it is signed.
- The error returned for insufficient balance.
- Maximum recipients per request, and what distinguishes `/sms/bulk` from
  `/sms/send` (both accept a recipient array).
- Whether rate limits count requests or recipients.
- A per-recipient failure status in send responses (only `queued` is shown).
  Get SMS Status does list `Failed`.

### Implications for this codebase

The driver (`lib/messaging/swiftqom.ts`) follows the Live API section, and
reads both spellings of the status reply. `node scripts/check-swiftqom.mts`
checks the key and sender IDs against the live API; `node
prisma/verify-messaging.mts` checks the request shape offline.

- Message lifecycle: `queued` → `sent` → `delivered` | `failed`. Our
  `SmsStatus.SENT` means "accepted by SwiftQom", not delivered.
- The message id is at `data[].message_id`, matched by `recipient`, not at
  the top level.
- Error text is in the `message` field of `{ status, message, code }`.
- Delivery can be tracked by polling Get SMS Status with the stored
  `providerMessageId`, which avoids an unauthenticated public webhook.
  Since 2026-10-30 each message is polled once automatically, a minute after
  sending (`lib/messaging/delivery-sweep.ts`), at most 8 requests a minute.
- SMS length: 160 GSM-7 characters per segment. A single non-GSM character
  (e.g. `…`, some accented letters) switches the whole message to UCS-2, which
  allows 70 characters per segment.
- The sender ID must be `approved` (see Get Sender ID) and registered with
  RURA before real traffic is delivered.
- **MTN's firewall can block a message after SwiftQom accepts it** (observed
  2026-10-21). An account-link SMS to an MTN number (078…) whose text held
  `http://localhost:3000/set-password/…` was accepted (`queued`, our `SENT`),
  then `POST /sms_status` reported `FAILED` with detail
  `UPSTREAM_STATUS_500: {"page_title":"Web Page Blocked!" … "URL":"bulk-sms.mtn.co.rw/api/sendSMS", "attack_ID":"20000008"}`:
  MTN's bulk-SMS gateway refused the request as an attack. The likely trigger
  is the `localhost` address (a common attack signature); whether MTN also
  blocks `https://primeschoolhub.com/…` links was **not tested** (the user
  chose not to spend another SMS). If production links are blocked too, ask
  SwiftQom/MTN to allow URLs for the sender ID. Only a delivery check shows it.

---

## Vendor Documentation

### 1. Introduction and API Overview

**SwiftQom API Documentation — Your Gateway to Powerful Communication**

SwiftQom is a versatile communication platform designed to streamline and
enhance your business interactions. Currently, SwiftQom offers a robust bulk
SMS service, allowing you to reach your audience efficiently and effectively.
As we continue to expand, SwiftQom will introduce additional communication
services, making it your go-to solution for all your messaging needs.

This documentation provides detailed insights into each API endpoint,
including request formats, available parameters, and response structures.

#### Current Services — SMS

The SwiftQom API currently supports bulk SMS messaging, enabling you to send
messages to large audiences efficiently.

Features:

- Message scheduling
- Delivery reports
- High throughput for large campaigns

Use cases:

- Marketing campaigns
- Alerts and notifications
- Two-factor authentication (2FA)

#### API Versioning

- Version Number: 1.0
- Release Date: 15th September 2024

#### Request and Response Formats

- Supported Formats: JSON is the primary format used for requests and
  responses.
- Headers:
  - `Content-Type: application/json`
  - `Authorization: Bearer {API_KEY}`

**[Note]** The two samples below were labelled the wrong way round on the
vendor page: the "Sample Request" was a response, and the "Sample Response"
was a curl request. Here they are labelled by what they actually are.

Sample response:

```json
{
  "data": [
    {
      "sender_id": "swiftqom"
    }
  ],
  "status": 200
}
```

Sample request:

```bash
curl --location 'https://swiftqom.io/api/dev/api/v1/sender_id' \
  --header 'x-api-key: <API_KEY>'
```

**[Note]** The vendor page printed a full API key in this example. It is
redacted here so that no credential-shaped string lives in the repository.

#### Rate Limiting & Quotas

To ensure fair usage, the SwiftQom API implements rate limits on the number
of requests that can be made within a certain period.

- You can make up to 1000 requests per hour.
- If you exceed the rate limit, the API will return a `429 Too Many Requests`
  response.
- Check the rate limit status in the `X-RateLimit-Remaining` header.

---

### 2. Authentication

To access the SwiftQom API, you must authenticate your requests using API
keys.

#### API Key-Based Authentication

When you register on SwiftQom, an API key will be generated and provided for
your account. This key is required to authenticate your requests.

- The API key must be included in the headers of each API request.
- API keys are unique per user and should be kept confidential to prevent
  unauthorized access.

#### Including the API Key in Requests

To authenticate your requests, include the `Authorization` header with the
value `Bearer {API_KEY}` in every API call.

```http
POST /api/v1/send-sms
Host: api.swiftqom.com
Authorization: Bearer your_api_key_here
Content-Type: application/json
```

- Authorization header: the value `Bearer` recognizes your request as
  authorized.
- Content-Type header: you must set this header to `application/json`, as all
  requests and responses are formatted in JSON.

#### Obtaining an API Key

1. Sign Up: register for an account on the SwiftQom platform.
2. API Key Generation: upon registration, navigate to your account settings
   to generate an API key.
3. Manage Your API Keys: you can regenerate or revoke API keys from your
   dashboard in case of compromised security.

#### Protecting Your API Key

- Do Not Share: never expose your API key in public forums, code
  repositories, or client-side code.
- Environment Variables: store API keys in environment variables or encrypted
  storage.
- Rotate Keys: periodically regenerate your API key to enhance security.
- Monitor Usage: regularly review your account for unusual API activity.

#### Error Handling in Authentication

```json
{
  "status": "error",
  "message": "Invalid API Key",
  "code": 401
}
```

`401 Unauthorized`: the API key provided is invalid, missing, or expired.

Common causes of authentication failure:

- Invalid API key or missing Authorization header.
- Expired API key.
- Incorrectly formatted request.

#### API Key Expiry

API keys do not expire by default, but you can regenerate them manually
through your account dashboard if needed. It's recommended to regenerate keys
if you suspect any security breaches or unauthorized access.

#### Rate Limiting and Throttling

Authenticated API requests are subject to rate limits to prevent abuse. If
your requests exceed the allowed rate, you'll receive a
`429 Too Many Requests` response. Rate limit usage is reported in response
headers:

- `X-RateLimit-Limit`: total number of requests allowed.
- `X-RateLimit-Remaining`: the number of requests left in the current time
  window.
- `X-RateLimit-Reset`: time until the rate limit resets.

---

### 3. Get Sender ID

Retrieves the list of registered Sender IDs associated with the account. A
Sender ID is the alphanumeric identifier that appears as the "From" field on
recipients' devices.

```http
GET /api/v1/sender-id
```

Authentication: `Authorization: Bearer {API_KEY}`

Request parameters: none.

Sample request:

```http
GET /api/v1/sender-id HTTP/1.1
Host: api.swiftqom.com
Authorization: Bearer your_api_key_here
Content-Type: application/json
```

Successful response:

```json
{
  "status": "success",
  "message": "Sender IDs retrieved successfully.",
  "data": [
    {
      "id": "12345",
      "sender_id": "SwiftQom",
      "status": "approved",
      "created_at": "2024-01-15T12:00:00Z",
      "last_used": "2024-08-20T09:30:00Z"
    },
    {
      "id": "12346",
      "sender_id": "PromoSMS",
      "status": "pending",
      "created_at": "2024-07-01T10:45:00Z",
      "last_used": null
    }
  ],
  "total_sender_ids": 2
}
```

Fields:

- `status`: whether the request succeeded (Success) or failed (Error).
- `message`: a descriptive message explaining the result.
- `data`: array of registered Sender IDs.
  - `id`: unique identifier for the Sender ID.
  - `sender_id`: the alphanumeric identifier used as the Sender ID.
  - `status`: approval status: `Approved` (usable), `Pending` (awaiting
    approval), `Rejected` (cannot be used).
  - `created_at`: when the Sender ID was created.
  - `last_used`: when the Sender ID was last used; `null` if never used.
- `total_sender_ids`: total number of Sender IDs on the account.

Error response:

```json
{
  "status": "error",
  "message": "Invalid API Key",
  "code": 401
}
```

Error codes:

- `401 Unauthorized`: the API key is invalid or missing.
- `403 Forbidden`: you do not have permission to access this resource.
- `500 Internal Server Error`: server issue; try again later.

Best practices:

- Status Tracking: regularly check that only approved Sender IDs are used.
- Inactive IDs: consider removing Sender IDs unused for a long time.
- Pending IDs: contact SwiftQom support if one stays pending for an extended
  period.

---

### 4. Get Balance

Retrieves the current available balance in the SwiftQom account, useful
before sending bulk SMS.

```http
GET /api/v1/balance
```

Authentication: `Authorization: Bearer {API_KEY}`

Request parameters: none.

Sample request:

```http
GET /api/v1/balance HTTP/1.1
Host: api.swiftqom.com
Authorization: Bearer your_api_key_here
Content-Type: application/json
```

Successful response:

```json
{
  "status": "success",
  "balance": 450.75,
  "currency": "USD",
  "message": "Account balance retrieved successfully."
}
```

Fields:

- `status`: overall result (Success) or failed (Error).
- `balance`: the current available credit.
- `currency`: the currency of the balance (e.g. USD, RWF).
- `message`: a descriptive message explaining the result.

Error response:

```json
{
  "status": "error",
  "message": "Invalid API Key",
  "code": 401
}
```

Error codes:

- `401 Unauthorized`: the API key is invalid or missing.
- `403 Forbidden`: the user does not have permission to access the balance.
- `500 Internal Server Error`: the request cannot be processed at this time.

---

### 5. Send SMS

Sends SMS messages, to a single recipient or many.

**[Note]** The vendor page title says `GET`. The endpoint is a `POST`.

```http
POST /api/v1/sms/send
```

Authentication: `Authorization: Bearer {API_KEY}`

Required parameters:

- `sender_id` (string): the approved Sender ID displayed on the recipient's
  phone. If not provided, the system's default Sender ID will be used.
- `recipients` (array of string): phone numbers in international format
  (e.g. `+25078xxxxxxx`).
- `message` (string): the content of the SMS. Must comply with SMS length
  constraints (typically 160 characters per SMS).

Optional parameters:

- `schedule_time` (string, ISO 8601): **[Note]** the vendor description here
  was copied from `sender_id`. See Send Bulk SMS for the correct meaning:
  when to send; sends immediately if omitted.
- `callback_url` (string): a URL to receive delivery reports and other status
  updates.

Sample request:

```json
{
  "sender_id": "SwiftQom",
  "recipients": [
    "+250123456789",
    "+250987654321"
  ],
  "message": "Welcome to SwiftQom! Your account has been activated.",
  "schedule_time": "2024-09-10T15:30:00Z",
  "callback_url": "https://example.com/callback"
}
```

Successful response:

```json
{
  "status": "success",
  "message": "Messages sent successfully.",
  "data": [
    {
      "recipient": "+250123456789",
      "message_id": "msgid12345",
      "status": "queued"
    },
    {
      "recipient": "+250987654321",
      "message_id": "msgid12346",
      "status": "queued"
    }
  ],
  "total_recipients": 2
}
```

Fields:

- `status`: overall result (Success) or failed (Error).
- `message`: a descriptive message explaining the result.
- `data`: details of each message sent. **[Note]** The vendor page's
  sub-field descriptions rendered as `[object Object]`. The sample shows
  `recipient`, `message_id` and `status`.
- `total_recipients`: total number of recipients in the request.

Error response:

```json
{
  "status": "error",
  "message": "Invalid Sender ID",
  "code": 400
}
```

Error codes:

- `400 Bad Request`: invalid parameters (e.g. missing or invalid Sender ID).
- `401 Forbidden` (sic): the API key is invalid or missing.
- `403 Forbidden`: no permission to use this endpoint.
- `500 Internal Server Error`: the request cannot be processed at this time.

Best practices:

- Segment recipients for larger campaigns.
- Send test messages before running large campaigns.
- Use callback URLs to receive real-time delivery updates.

---

### 6. Send Bulk SMS

Sends large-scale SMS campaigns to multiple recipients simultaneously.

**[Note]** The vendor page title says `GET`. The endpoint is a `POST`.

```http
POST /api/v1/sms/bulk
```

Authentication: `Authorization: Bearer {API_KEY}`

Required parameters:

- `sender_id` (string): the approved Sender ID for the campaign.
- `recipients` (array of string): phone numbers in international format
  (e.g. `+25078xxxxxxx`).
- `message` (string): the content of the SMS. Typically limited to 160
  characters per message, or more if using multi-part SMS.

Optional parameters:

- `schedule_time` (string, ISO 8601): the time at which the campaign should
  be sent. If not provided, the message is sent immediately.
- `callback_url` (string): URL to receive delivery reports and other updates
  for each recipient's SMS status.

Sample request:

```json
{
  "sender_id": "SwiftQom",
  "recipients": [
    "+250123456789",
    "+250987654321",
    "+254700000000"
  ],
  "message": "Join our sale today! Discounts on all products at SwiftQom.",
  "schedule_time": "2024-09-15T12:00:00Z",
  "callback_url": "https://example.com/callback"
}
```

Successful response:

```json
{
  "status": "success",
  "message": "Bulk SMS campaign initiated successfully.",
  "data": [
    {
      "recipient": "+250123456789",
      "message_id": "msgid12345",
      "status": "queued"
    },
    {
      "recipient": "+250987654321",
      "message_id": "msgid12346",
      "status": "queued"
    },
    {
      "recipient": "+254700000000",
      "message_id": "msgid12347",
      "status": "queued"
    }
  ],
  "total_recipients": 3
}
```

Fields:

- `status`: overall result (Success) or failed (Error).
- `message`: a descriptive message explaining the result.
- `data`: the status of each message in the bulk request.
  - `status`: per-recipient status (e.g. Queued, Sent, Delivered).
  - `message_id`: a unique identifier for the message.
  - `recipient`: the recipient's phone number.
- `total_recipients`: total number of recipients in the request.

Error response:

```json
{
  "status": "error",
  "message": "Failed to send messages. Invalid Sender ID",
  "code": 400
}
```

Error codes:

- `400 Bad Request`: invalid parameters (e.g. missing or invalid Sender ID).
- `401 Forbidden` (sic): the API key is invalid or missing.
- `403 Forbidden`: the user is not authorized to send bulk SMS.
- `500 Internal Server Error`: the request cannot be processed at this time.

Best practices:

- Segment Recipients: keep messages relevant to specific groups.
- Monitor Campaigns: use the callback URL to track delivery of each SMS.
- Avoid Overloading: be mindful of SMS size and sending rate for large
  volumes.

---

### 7. Get SMS Status

Retrieves the delivery status of a previously sent SMS: delivered, still
pending, or failed.

**[Note]** This page gives three conflicting forms of the endpoint: title
`GET`, the URL below, and the sample request below. See Integration Notes.

Endpoint URL (as published):

```http
https://swiftqom.io/api/dev/api/v1/sms_status
```

Sample request (as published):

```http
POST /api/v1/sms/status/msgid12345
```

Authentication: `Authorization: Bearer {API_KEY}`

Path parameters (as published):

- `message_id` (string): the unique identifier of the SMS whose status you
  want, as returned when sending.
- `recipients` (string): phone numbers in international format
  (e.g. `+25078xxxxxxx`). **[Note]** Probably copied from the send page.
- `message` (string): the SMS content. **[Note]** Probably copied from the
  send page.

Successful response (published as a JSON schema, not an example):

```json
{
  "type": "object",
  "properties": {
    "data": {
      "type": "object",
      "properties": {
        "country": { "type": "string" },
        "error_message": { "type": "string" },
        "message": { "type": "string" },
        "message_id": { "type": "string" },
        "phone": { "type": "string" },
        "sender_id": { "type": "string" },
        "status": { "type": "string" }
      }
    },
    "status": { "type": "number" }
  }
}
```

Fields (as described in prose, which does not match the schema above):

- `status`: overall result (Success) or failed (Error).
- `message`: a descriptive message explaining the result.
- `data`: details about the SMS message status:
  - `message_id`: a unique identifier for the message.
  - `recipient`: the recipient's phone number.
  - `status`: per-recipient status (e.g. Queued, Sent, Delivered, Failed).
  - `sent_at`: when the message was sent.
  - `delivered_at`: when the message was delivered (if applicable).

Error response:

```json
{
  "status": "error",
  "message": "Message ID not Found.",
  "code": 404
}
```

Error codes:

- `404 Not Found`: the `message_id` does not exist or cannot be found.
- `401 Unauthorized`: the API key is invalid or missing.
- `403 Forbidden`: the user is not authorized (published text says "to send
  bulk SMS", apparently copied).
- `500 Internal Server Error`: there was an issue with the server while
  processing the request.

Usage scenarios:

- Campaign Monitoring: track delivery of bulk campaign messages.
- Transactional Messages: verify important notifications were delivered.
- Error Handling: detect failed messages and retry or notify the user.
