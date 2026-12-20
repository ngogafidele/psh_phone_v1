# Phone app API (`/api/mobile/v1`)

Added 2026-12-20 for the Expo app in `mobile/`. The website does not use it.

## How a call is authorised

1. `withMobileAuth` (`lib/mobile/route.ts`) reads `Authorization: Bearer <access token>`, verifies it
   (`lib/mobile/tokens.ts`, HMAC-SHA256 with `MOBILE_TOKEN_SECRET`) and checks its `MobileSession` row is
   still open (`lib/mobile/sessions.ts`). Any failure is `401 { code: "sign_in_again" }`.
2. It runs the handler inside `runAsMobileUser` (`lib/mobile/context.ts`, `AsyncLocalStorage`).
3. `getCurrentUser` (`lib/authz.ts`) takes the user from there instead of NextAuth's cookie, then re-reads
   the row exactly as for the website. So `getSchoolAccess`, `getFeatureAccess` and every Server Action
   behave the same for phones.
4. Writes call the website's own Server Actions with a `FormData` built from the JSON body
   (`formDataFrom`). Reads call the existing `lib/queries/*` functions with the school the access check
   returned.

A refused school, a switched-off feature or another school's record is always `404 { code: "not_found" }`.

## Tokens and sessions

- Access token: 30 minutes, claims `sub` (user id), `sid` (MobileSession id), `typ: "psh-mobile-access"`.
- Refresh token: 32 random bytes, 30 days, replaced on every `/auth/refresh`. Only its SHA-256 is stored.
  Presenting the previous token again (a replay) revokes the session.
- Sign-in uses `verifyCredentials` (`lib/credentials.ts`), the same check NextAuth uses. An account on its
  temporary password gets `403 { code: "password_change_required" }`.
- Sign-in is limited to 10 tries per 15 minutes per address (last `X-Forwarded-For` entry, the one Nginx
  adds) and per sign-in name, in memory (`lib/mobile/rate-limit.ts`).
- No `MOBILE_TOKEN_SECRET` (or one under 32 bytes): every route answers `503 { code: "not_configured" }`.

## Endpoints

| Method | Path | Body or query | Reuses |
| --- | --- | --- | --- |
| GET | `/meta` | none, no sign-in | |
| POST | `/auth/login` | `identifier, password, deviceName?, platform?, appVersion?` | `verifyCredentials` |
| POST | `/auth/refresh` | `refreshToken` | |
| POST | `/auth/logout` | none | |
| GET | `/me` | none | `getAccessibleSchools`, `getSwitchedOffFeatures` |
| GET | `/schools/{id}/students` | `?q=` (2+ characters) | `searchStudentsAction` |
| GET | `/schools/{id}/students/{studentId}` | none | `getStudentProfile`, `isSeniorMember`, `getStudentDisciplinePoints` |
| GET | `/schools/{id}/permissions` | `?status=out\|overdue\|upcoming\|returned&page=` | `listPermissions`, `getPermissionSummary` |
| POST | `/schools/{id}/permissions` | `studentId, destination, reason, departsAt, returnsBy, notifyParent` | `grantPermissionAction` |
| POST | `/schools/{id}/permissions/{pid}/return` | none | `markReturnedAction` |
| GET | `/schools/{id}/violations` | none | |
| POST | `/schools/{id}/discipline/records` | `studentId, violationId, occurredAt, pointsDeducted, notes?, notifyParent` | `recordViolationAction` |

Times for permissions are Kigali wall-clock `YYYY-MM-DDTHH:mm`, as the website's form sends; `occurredAt`
is `YYYY-MM-DD`. Responses give moments as ISO strings. Parent 1 is texted only when `notifyParent` is true.

## The whole website: views, actions and files (phone parity, 2026-12-20)

Rather than one hand-written route per page, three generic routes run the website's own code with the
phone's signed-in user (`runAsMobileUser`), so every role check, feature switch and school check is the
website's own and cannot drift:

| Method | Path | What it runs |
| --- | --- | --- |
| GET | `/schools/{id}/views/{name}?…` | `SCHOOL_VIEWS` (`lib/mobile/views/`): the page's own access checks and queries, as JSON |
| POST | `/schools/{id}/actions/{name}` | `SCHOOL_ACTIONS` (`lib/mobile/actions/index.ts`): the page's Server Action, with a `FormData` built from `{fields, args}` (JSON) or multipart with an `_args` entry for uploads |
| GET | `/schools/{id}/files/{path}` | `SCHOOL_FILES` (`lib/mobile/files.ts`): the website's own PDF, Excel and JSON route handlers, by their path below `/schools/{id}` |
| GET/POST/GET | `/system/views/{name}`, `/system/actions/{name}`, `/system/files/{path}` | The same for System Monitors (`SYSTEM_VIEWS`, `SYSTEM_ACTIONS`, `SYSTEM_FILES`) |

A view that finds nothing, a name that is not registered, another school's id, and an action the website
denies all answer 404, as the website does. An action answers `{ok: true, result}` with the action's own
result, field errors and confirmations included; the phone resubmits for two-step confirmations (typed
deletes, duplicate records, the SMS cost) exactly as the website's forms do. `lib/mobile/files.ts` is
generated from every `route.ts` under `app/schools` and `app/system`; add a line there when a new download
is added. A System Monitor's "view as" is not offered on the phone: monitors act as themselves.

## Checking it

`scripts/mobile-api-smoke.sh` runs 32 checks (sign-in, refresh rotation and replay, sign-out, search,
student card, record, grant, return, and cross-school 404s) against a local seeded database. Unit tests:
`tests/unit/mobile-tokens.test.mts`. `scripts/mobile-parity-smoke.sh` runs 53 more: every school and
system view, roles (staff, administrator, monitor), school isolation for views, actions and files, the
website's PDFs and Excel files, field errors, and a feature switched off and back on.
