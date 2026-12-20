# Building out the Studies feature

Suggestions written 23 October 2026, after reading `REB-Subjects-by-Class.docx`
and `RTB-Trades-Levels-and-Modules.docx` in this folder and comparing them with
how Studies works in the code. Nothing has been built from this yet.

## What the two documents contain

**REB-Subjects-by-Class.docx**

- Subjects per class, P1–P6 and S1–S6, taken from the REB e-learning catalogue.
- No Nursery.
- It says itself that the lists may be incomplete. S2 and S3 list fewer subjects
  than S1, which looks like a gap in the catalogue rather than the curriculum.
- For S4–S6 the subjects are options, not what every student takes.
- Some subjects are named differently from one level to the next:
  - "Physical Education" vs "Physical Education and Sports"
  - "Creative Arts: Music and Fine Arts" vs "Creative Arts"
  - "Advanced Mathematics" in S4–S5 vs "Mathematics" in S6

**RTB-Trades-Levels-and-Modules.docx**

- 44 trades, each split into levels, with module names for each level.
- Many rows say "Not verified", and two level placements are marked uncertain.
- Many trades exist only at Level 1–2.
- Some trade names keep typos from the website ("Techology", "Tairoling",
  "Perfoming").

**Neither document gives credits, hours or periods.** Schools still have to
enter credits themselves.

## How that compares with Studies today

Each school types its own subjects. A subject is taught at one or more levels,
with credits per level (`Subject` and `SubjectLevel` in `prisma/schema.prisma`).
Which levels a school can use comes from its classification
(`lib/academic-levels.ts`): Nursery 1–3, Primary 1–6, Senior 1–6, or, for TVET,
Level 3–5.

The documents add three things the app does not have:

1. **A national list to start from**, instead of typing every subject.
2. **Trades for TVET schools.** On 2026-10-19 it was decided not to record
   trades, and the app knows only Levels 3–5.
3. **Subject choices at S4–S6.** The REB document hints at this but does not
   describe combinations.

## Suggested build, in stages

### Stage 1: add subjects from the national list (no database change)

- Keep both lists in the code as read-only reference data, for example
  `lib/curriculum/reb.ts` and `lib/curriculum/rtb.ts`.
- Add a button on the Studies page, such as "Add from the REB list". It shows
  the levels the school offers; the administrator ticks the subjects they want
  and enters credits.
- Each ticked subject becomes an ordinary `Subject` with its `SubjectLevel`
  rows, so editing, switching off and teaching posts work as they do now.
- The list only offers suggestions. A school can still add subjects that are
  not on it, rename them, or leave some out, because the documents say they
  are incomplete.
- The naming differences need settling once, so that "Physical Education"
  across P1–S6 becomes one subject with many levels rather than several
  subjects.
- Keeping the lists in code rather than the database suits data that is
  national, rarely changes, and should have its changes tracked in git. A
  database table would also need screens for a System Monitor to maintain it.

### Stage 2: trades for TVET schools (needs a migration)

- Add a school-owned `Trade`, linked by the usual `(id, schoolId)` composite
  key.
- Give each class an optional trade (`PhysicalClass.tradeId`), so a TVET class
  becomes "Software Development, Level 4".
- Give each subject an optional trade (`Subject.tradeId`). With a trade, it is
  a **module**. Without one, it is a general subject taught across trades, such
  as English or Entrepreneurship.
- The RTB list then fills in modules per trade and level, the same way Stage 1
  fills in subjects.
- This reverses the 2026-10-19 decision. Offering the trades listed only at
  Level 1–2 would also mean adding Level 1 and Level 2, which needs a migration:
  the database accepts only the listed level names (CHECK
  `SubjectLevel_level_check`).

### Stage 3: subjects that fit the class

- Use the class's level, and its trade where it has one, to narrow which
  subjects can be chosen when assigning a teacher to a class. This is already
  on the build plan's "not yet built" list.

### Stage 4: S4–S6 combinations (optional)

- Model a combination as a named set of subjects (for example PCM, MEG) and
  give each S4–S6 class one.
- The documents do not list combinations. The idea comes from how Rwandan
  A-level works generally, so it needs a source before it is built.

### Later: marks and report cards

- The main part of Studies not built yet, and what the Reports page is waiting
  for.
- Safer to build after Stages 1–3. Each mark must keep a copy of the credits it
  was earned under, so editing a subject later cannot change old results.

## Decisions needed first

1. Are national subjects offered only as a starting list, or does the list
   limit what a school can add? Recommended: a starting list only.
2. Is the "trades not recorded" decision reversed for TVET schools?
3. Should TVET Levels 1 and 2 be added?
4. Are the "Not verified" and uncertain rows offered, hidden, or offered with a
   warning?
5. Who settles the naming differences and fixes the typos?

## Recommended starting point

Stage 1: it is small, needs no database change, and saves every school a lot of
typing.
