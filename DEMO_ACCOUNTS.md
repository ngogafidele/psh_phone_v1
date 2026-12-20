# Demo accounts

Seeded by `prisma/seed.mts`. Re-run `npx prisma db seed` to restore them — it is
deterministic and safe to run repeatedly, removing only its own demo rows.

**All seven accounts use the password `Password123!`**, and sign in with their
email in the "Username or email" field: they were made before usernames.

These are local demo credentials, not secrets: the same password is in the seed
source. Do not reuse this file's pattern for real accounts.

## Accounts

| Email | Role | School |
| --- | --- | --- |
| `monitor@sms.demo` | System Monitor | all three |
| `admin@kigaliheights.demo` | School Admin | Kigali Heights Academy |
| `staff@kigaliheights.demo` | Staff | Kigali Heights Academy |
| `admin@rwamaganagirls.demo` | School Admin | Rwamagana Girls School |
| `staff@rwamaganagirls.demo` | Staff | Rwamagana Girls School |
| `admin@nyamiramboprimary.demo` | School Admin | Nyamirambo Primary School |
| `staff@nyamiramboprimary.demo` | Staff | Nyamirambo Primary School |

Names, for reference: Claudine Ineza (monitor); Beatrice Uwimana and Samuel
Kagabo (Kigali Heights); Josephine Mukandayisenga and Alphonse Rutayisire
(Rwamagana); Vincent Nkurunziza and Esperance Mukamurenzi (Nyamirambo).

## Where each one lands

| Signing in as | Goes to |
| --- | --- |
| System Monitor | `/system` — every school, plus **Create School** |
| School Admin or Staff | straight into their own school dashboard |

Only the System Monitor can reach `/system`. Everyone else gets a 404 there, and
there is no cross-school page for them at all — the school workspace is the
whole application. A monitor inside a school has an **All schools** link back;
school users deliberately do not.

## What differs by role inside a school

| | Admin | Staff |
| --- | --- | --- |
| View everything in their school | yes | yes |
| Record discipline, staff attendance, leave requests | yes | yes |
| Configure violations (add / edit / retire) | yes | **no** |
| Class and subject assignments | yes | **no** |
| Approve or reject leave | yes | **no** |
| Change the current term | yes | **no** |

Each of those is enforced in the Server Action as well as hidden in the UI.

## Accounts created through Create School

A school administrator created from the System Monitor homepage gets an
**account link**, shown in the dialog and under System links on `/system` until
it is used. Opening it (`/set-password/…`) lets them choose a username and a
password, and they then sign in with the username; until then they cannot sign
in at all. The form takes an email, a Rwandan mobile, or both. Accounts created before 2026-10-20 with a
temporary password are still held at `/change-password` until they set their own.

Use a throwaway address to try it, not one of the accounts above. If you enter
an email that already exists, that account is added as administrator instead and
its password is left untouched.

## Demo data

| School | Students | Staff | Discipline records |
| --- | --- | --- | --- |
| Kigali Heights Academy | 26 | 10 | 38 |
| Rwamagana Girls School | 14 | 6 | 26 |
| Nyamirambo Primary School | 13 | 5 | 28 |

The academic year runs January to December with three terms, and the seed places
"today" inside Term 3, so Terms 1 and 2 hold history while the current term has
live data.
