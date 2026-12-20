# Prime School Hub phone app

The Android app (Expo SDK 58, Expo Router, TypeScript) for staff and school administrators. It talks to the
web app's phone API, `/api/mobile/v1` (see `../context/mobile-api.md`), and stores nothing about students or
parents on the phone: only the sign-in token (in the Android Keystore) and the chosen school.

## What it does

Everything the website does, for every role (phone parity, 2026-12-20). Screens are in `src/app/`:

| Area | Screens |
| --- | --- |
| Signing in | `sign-in.tsx`, `choose-school.tsx` |
| Home | `(school)/today.tsx`: counts, what needs attention, the gate, quick actions, every feature |
| Students | `(school)/students/`: overview, list with filters, class, full profile (edit, photo, guardians, move, leave, delete), Excel import, gate card |
| Staff | `(school)/staff/`: list, add, profile (edit, role, posts, leave, login, reset password) |
| Discipline | `(school)/discipline/`: overview, violations, class, student, record, decisions, SMS |
| Permissions | `(school)/permissions/`: gate list, grant, return, edit |
| Messaging | `(school)/messaging/`: broadcasts, compose with the SMS cost, credit requests |
| Studies | `(school)/studies/`: levels and subjects (TVET modules, trades, RTB list, pass lines), mark sheets with tests, marks entry and Excel upload, re-assessments, results, remarks, marksheet, report cards |
| Timetable | `(school)/timetable/`: bell schedules, class lessons, teacher weeks, cover |
| Settings, Deleted, Help | `(school)/settings.tsx`, `deleted.tsx` (monitors), `support.tsx` |
| System Monitor | `system/`: schools (create, features, classification), SMS credit and provider, accounts and links, finances, budgets, invoices, Help inbox |

Downloads (PDF and Excel) are the website's own files, fetched with the phone's sign-in and handed to
Android's share sheet (`downloadAndShare` in `src/api/school.ts`).

Everything the server decides (who may see what, the 404 for another school, the points cap, the SMS
wallet) stays on the server; the app only shows the server's answer in its own words.

## Run it on a phone during development

1. On the computer running the web app, set `MOBILE_TOKEN_SECRET` in `.env`
   (`openssl rand -base64 32`), apply the migrations and start it: `npm run dev`.
2. Here: `npm ci`, then start Expo pointed at that computer on the same Wi-Fi:

   ```bash
   EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 npx expo start
   ```

3. Open it with Expo Go on the phone (scan the QR code), if Expo Go supports SDK 58 on that phone; otherwise
   make a development build with EAS (below).

Sign in with a demo account from `../DEMO_ACCOUNTS.md` when using the seeded local database.

## Checks

```bash
npm run typecheck   # TypeScript
npm test            # unit tests (Kigali time, budget periods)
npx expo export --platform android   # proves the Android bundle builds
```

## Build and release (needs accounts the company owns)

1. `npm install -g eas-cli`, then `eas login` with the company's Expo account and `eas init` (adds the
   project id to `app.json`).
2. Put the testing deployment's address in `eas.json` (the `REPLACE-WITH-…` placeholders).
3. `eas build --profile preview --platform android` makes an APK to install on test phones.
4. `eas build --profile production --platform android` makes the App Bundle for Google Play. Google Play App
   Signing keeps the release key.
5. In Google Play Console (the company's developer account): create the app `com.primeschoolhub.app`, fill
   the store listing, the privacy policy link and the Data safety form, then upload to the internal testing
   track (`eas submit --profile production --platform android` can do the upload).
