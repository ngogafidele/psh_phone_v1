# Page override: Login, set-password, change-password

Routes: `/login`, `/set-password/[token]` (account link), `/change-password`
(temporary-password gate). Files: `app/(auth)/*`, `components/auth/*`
(`login-form.tsx`, `set-password-form.tsx`, `change-password-form.tsx`).

**Scope: minimal, careful changes only.** The login look was redesigned recently
(commits `7832135`, `e5a6780`): campus photo with a dark overlay, white card,
logo tile, features list on desktop. Keep that design. Do not touch NextAuth,
redirects, the 8-hour session, the `mustChangePassword` gate, or what the forms
post.

## What may change

- **Password fields:** add a **Show / Hide** toggle button (44 px, `aria-label="Show password"`, `aria-pressed`). Keep `autoComplete` values (`username`, `current-password`, `new-password`).
- **Set/change password:** live checklist of the *existing* rules under the new-password field (each rule with ✓ / ✗ icon **and** text), and a "Passwords match" line under confirm. Same rules as the server; the server stays the authority.
- **Errors:** one `role="alert"` message above the submit button in danger tone with icon, two wordings (2026-12-03): next-auth's `CredentialsSignin` gets "That username or email and password don't match, or this account can't sign in yet. Check that Caps Lock is off and try again." (generic: must not reveal whether the account exists, is switched off or has no password yet); anything else (offline, a lost request, the database unreachable) gets "Couldn't reach Prime School Hub. Check your internet connection and try again in a moment." Focus moves to it.
- **Pending state:** "Signing in…" / "Saving…" with spinner; button keeps its width.
- **Inputs:** 44 px tall on touch, 16 px text, `--input` border at 3:1 (MASTER §6.2), visible labels (no placeholder-only).
- **Expired / used account link:** a clear card: what happened ("This link has expired or was already used"), and what to do ("Ask your school administrator or Prime Systems Hub for a new link"). No form shown.

## Overrides to MASTER

| MASTER rule | Here instead | Why |
| --- | --- | --- |
| No decorative images | The campus photo stays on the login page | Existing, approved brand moment. |
| — | **Adopted 26/11/2026 (decision D3).** Photo is `public/images/background.webp` (≈ 295 KB). Phase 4 serves a smaller variant to narrow screens (e.g. ≤ 60 KB at 720 px wide via `image-set()` / a second file) and must keep the overlay so text contrast stays ≥ 4.5:1. Photo on login only; set-password and change-password stay plain. | First load on 3G; the form must be usable before the photo arrives (overlay colour as background fallback). |
| Light theme | White text on the photo overlay (as now) checked at ≥ 4.5:1 against the *lightest* overlay stop (`slate-950/60`). | |

## Must stay

- Wording of headings, labels and buttons; the forgot/help link text.
- Layout order: logo → heading → card with form. Works at 360 px with the keyboard open (the submit button visible without closing the keyboard: no extra content between fields and button).
