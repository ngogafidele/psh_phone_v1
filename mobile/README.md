# Prime School Hub phone app

The Android app (Expo SDK 58, Expo Router, TypeScript) for staff and school administrators. It talks to the
web app's phone API, `/api/mobile/v1` (see `../context/mobile-api.md`), and stores nothing about students or
parents on the phone: only the sign-in token (in the Android Keystore) and the chosen school.

## What it does (version 1)

| Screen | File |
| --- | --- |
| Sign in | `src/app/sign-in.tsx` |
| Choose a school (members of several) | `src/app/choose-school.tsx` |
| Today: out, overdue, not left yet, quick actions | `src/app/(school)/today.tsx` |
| Find a student | `src/app/(school)/students/index.tsx` |
| Student card with Call Parent 1 | `src/app/(school)/students/[studentId].tsx` |
| Gate list with Mark returned | `src/app/(school)/permissions/index.tsx` |
| Grant permission to leave | `src/app/(school)/permissions/new.tsx` |
| Record a violation | `src/app/(school)/discipline/new.tsx` |
| Account and sign out | `src/app/(school)/account.tsx` |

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
npm test            # unit tests (Kigali time helpers)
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
