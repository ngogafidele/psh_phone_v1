# Context

Working notes for this codebase: what it is, how it is put together, and the
things that have already caught someone out. Written for whoever picks it up
next, human or agent.

The code is always the source of truth. These files exist for the parts the
code cannot tell you — why a decision went the way it did, and what breaks if
you undo it.

## Where to look

| I want to… | Read |
| --- | --- |
| Understand what this app is and who uses it | `project-overview.md` |
| Find where something lives, or how the data model fits together | `architecture.md` |
| Know what is built, what is stubbed, and what to touch carefully | `build-plan.md` |
| Write code that matches the house style | `code-standards.md` |
| Check how a library is actually wired up here | `library-docs.md` |
| Understand why something that "should work" doesn't | **`gotchas.md`** |
| Know how to verify a change | **`verification.md`** |
| Put it live on the Contabo VPS, or deploy an update | `../DEPLOYMENT.md` |
| Sign in as a demo user | `../DEMO_ACCOUNTS.md` |
| See what has been done recently | `progress-tracker.md` |
| Build UI that matches | `ui-rules.md`, `ui-registry.md`, `ui-tokens.md` |

Start with `project-overview.md`, then `gotchas.md`. The second one will save
you more time than its length suggests.

## The four things that shape most decisions here

1. **School isolation is a database guarantee, not a convention.** Every
   school-owned row carries `schoolId`, and cross-entity relations are
   composite foreign keys on `(id, schoolId)`. A student cannot be enrolled in
   another school's class even if the application code is wrong.
2. **A `schoolId` from a request is a coordinate, never a permission.** Pages
   and actions re-resolve access through `lib/authz.ts` and use the school the
   *server* returned. Unauthorized access is a 404, not a 403 — telling an
   outsider a school exists is itself a disclosure.
3. **History is ended, not deleted.** Enrolments, assignments and leave keep
   their records. Values that can drift are derived rather than stored —
   discipline points from their records, leave days from their dates — and
   values that must not drift are snapshotted at the moment they applied.
4. **Audit fields are load-bearing.** `recordedById`, `requestedById`,
   `decidedById` exist so a school can answer "who did this, and when".
   Migrations that would orphan them are wrong, not merely risky.

## Keeping these current

Update `progress-tracker.md` and `ui-registry.md` after feature work. If
something cost you an hour, add it to `gotchas.md` — that file is the highest
-value thing here precisely because it records what nobody would guess.
