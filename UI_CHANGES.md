# UI changes to test

The redesign of Prime School Hub's screens, ready for testing on the testing
deployment (now on Vercel; it was **primeschool.duckdns.org**, which is gone)
before it goes to schools. The audit IDs in brackets
(SD-16, PM-01…) refer to `UI_AUDIT.md`, where each problem is described.

## What changed, and what did not

- **Changed:** how pages look and behave, above all on phones: lists become
  cards, buttons are bigger, costs and results are shown before you confirm,
  and typed work is protected.
- **Not changed:** the data, who may see or do what, sign-in and the 8-hour
  session, the downloadable PDFs and Excel files (report cards, slips, rosters,
  discipline reports), and what each form saves. A school still cannot see
  another school's pages or records: a read-only check of 46 URLs passed on
  26/11/2026.

## Before you start

- **Use two screens:** a phone (or a browser at 360 px wide) and a computer.
  Most changes are for phones. **Nothing should ever need sideways scrolling.**
- **Sign in as each role** you can: System Monitor, School Administrator,
  Head Teacher, ordinary Staff. Several screens differ by role.
- **SMS is real on the testing server.** It shares the production SMS account,
  so texts reach real phones and cost real credit. Use a school whose parent
  numbers are yours, or stop at the confirm step.
- **On a computer, try the keyboard:** Tab through a page, and check every
  focused control shows a clear blue ring.

## Everywhere

- [ ] On a phone, every button and link you tap is at least a fingertip wide
  (44 px), and nothing is cut off at the right edge.
- [ ] A thin bar runs across the top while a page loads (SH-03).
- [ ] Dialogs open as a sheet from the bottom on phones; the Save / Cancel row
  stays at the bottom while the form scrolls (SH-01).
- [ ] Error messages stay until you close them; success messages go by
  themselves (SH-13).
- [ ] Buttons say what they are doing while they work: "Saving…",
  "Recording…", "Sending…" (SH-19).
- [ ] Turn the phone's connection off and press Save on any form: you get a
  message saying the connection dropped, and what you typed is still there.

## 1. Marks (Studies)

- [ ] Open a class → a subject's mark sheet. Student names and test headings
  stay in view while you scroll in either direction (SD-18, SD-19).
- [ ] Type marks: arrows and Enter move between cells; Enter on the last row
  goes to Save. A changed cell is tinted and marked with a dot (SD-20).
- [ ] Type a mark that is too high: the error shows when you leave the cell,
  and again in a list under the grid.
- [ ] With unsaved marks, click a term, the breadcrumb or the sidebar: you are
  asked before leaving (SD-17). Reload the page: the browser asks too.
- [ ] The bar at the bottom reads "3 unsaved changes", then "Saving…", then
  "Saved 14:32" (SD-16).
- [ ] Results: names stay visible when scrolling sideways; print the page and
  it comes out landscape (SD-44).
- [ ] Remarks: the same save bar and leave warning (SD-45).

## 2. Students

- [ ] Students list on a phone: each student is a card showing **Parent 1
  phone**, or a warning badge when it is missing or not a Rwandan mobile
  (SL-01, SL-03).
- [ ] Search shows a spinner while loading; the × clears it; while filtering,
  the header says "3 match" (SL-04, SL-07).
- [ ] Search for nonsense: the empty state offers **Clear filters** (SL-06).
- [ ] Class roster: "Full" appears on a full class, and Enrol is blocked with
  the reason (CR-02). The header says "N match" instead of "places filled"
  while filtering (Q1).
- [ ] **Enrol student**: a search box over the students; choose one already in
  another class: it says "This moves … from S2 B to S2 A" and the button reads
  **Move to S2 A** (CR-03, CR-04).
- [ ] Student profile on a phone: Parent 1 sits right under the name with a
  big **Call Parent 1** button (SP-01, SP-02). With a bad number: a warning and,
  for administrators, **Edit phone** (SP-03).
- [ ] "More about this student" links to Discipline, Marks and results and
  Permissions instead of "Coming soon" (Q2).
- [ ] Add / edit a student: fields grouped, required ones marked *, Parent 1
  phone warns when you leave the field. Submit with an error: it shows next to
  Save. Close with something typed: you are asked first (SA-01–06).

## 3. Discipline

- [ ] Class roster: every student has a **Record** button; recording takes
  three taps from the list (DI-05). On a phone it is a card (DI-06).
- [ ] The record dialog's title is the **student's name and class**, so a
  wrong row is obvious (DI-23).
- [ ] Violations are grouped by category; points have − / + buttons and say
  "up to N" (DI-24, DI-25).
- [ ] "Text Parent 1" shows the school's SMS balance (DI-28).
- [ ] After recording, the message names the student: "Recorded for Uwase
  Aline. 38 / 40 this term." (DI-27).
- [ ] Record between midnight and 02:00: the date defaults to **today in
  Kigali**, not yesterday (DI-33).
- [ ] Record for the whole class: the "28 of 32 selected" bar stays at the top
  while you scroll the list (DI-31).
- [ ] Violations page: **Retire** asks first; **Restore** is one tap (DI-18).

## 4. Permissions

- [ ] On a phone each permission is a card; **Mark returned** is a visible
  button on every Out or Overdue card (PM-01).
- [ ] Mark returned asks "Mark Uwase returned at 14:32?" (PM-02).
- [ ] On a computer, Mark returned sits next to the status, not off to the
  right.
- [ ] Grant permission: dates are typed as DD/MM/YYYY and times as 24-hour
  (D2); under Back by, the chips +1 hour, +3 hours, End of day, Tomorrow 08:00
  fill the field (PM-12).
- [ ] After granting, the dialog shows **Open slip**, which opens the same A5
  slip as before (PM-14). **Compare one slip with one printed before the
  redesign: it should be identical.**
- [ ] Tap the stat cards: each opens its filter (PM-05).

## 5. Dashboard

- [ ] The school's name, year · term and the term's dates at the top (DB-07).
- [ ] Up to four figures, two to a row on phones, each opening its feature
  (DB-06).
- [ ] With no SMS left, a "Needs attention" line links to Messaging (DB-10).
- [ ] On phones, feature cards are compact rows (DB-08).
- [ ] **Note:** the school logo is now changed on Settings, not on the
  dashboard.

## 6. Messaging

- [ ] New message on a phone: tick a few parents; a bar at the bottom shows
  "3 parents × 1 SMS — 3 SMS" and **Balance after sending** (MS-10, MS-11).
- [ ] Choose more parents than the wallet can pay for: "Not enough SMS" in red,
  and a link to request more (MS-13).
- [ ] Choose students without a usable number: "N skipped (no usable phone).
  See who" shows exactly them (MS-14).
- [ ] The confirm button reads "Send 3 SMS", then "Sending…" (MS-15).
- [ ] Leave the page with a message typed: you are asked first (MS-19).
- [ ] Delivery report on a phone: a card per parent with the reason when it
  failed (MS-21); the counts at the top filter the list (MS-22).
- [ ] Retry failed: the dialog shows the total SMS and the balance after
  (MS-23).
- [ ] Leave a report that is still sending open in a background tab: it stops
  refreshing until you come back (MS-06, MS-25).

## 7. Staff

- [ ] Directory on a phone: cards that keep contract, department and hire date
  (SF-01).
- [ ] **End** on a teaching post asks first, naming the person and the post
  (SF-10).
- [ ] Approve / Reject leave opens a dialog with an optional reason; the
  reason then shows with the decision (SF-11, Q3).
- [ ] Attendance tiles add up, "On leave" included (SF-12).
- [ ] Log leave: the working days are shown while you type the dates (SF-19).

## 8. System Monitor area, Settings, Deleted

- [ ] /system: a bar at the top (Schools · SMS · Accounts · Finances) jumps to
  each part; the schools come right after the figures (SM-01).
- [ ] On a phone, SMS requests are cards with **Approve** and **Reject** in
  view (SM-02). School cards show all three buttons (SM-03).
- [ ] Allocate / Reduce / Approve: "Wallet becomes 1,200 SMS" as you type, and
  the button names the amount (SM-04).
- [ ] Inside a school, a monitor sees "You are a System Monitor in …" with
  **All schools** (SM-25).
- [ ] Finances on a phone: cards; budgets say "Over budget by RWF 40,000" in
  words (SM-18, SM-20).
- [ ] Deleted: Restore visible on every card; one empty state when nothing is
  deleted (SM-28, SM-29).
- [ ] Settings: after saving, "Saved 14:32"; leaving with unsaved changes asks
  first (SE-01). Finished years fold to one line (SE-05).

## 9. Sign in and passwords

- [ ] Every password box has an eye button to show or hide it (AU-02).
- [ ] A wrong password shows the same message as before, now just above Sign
  in (AU-03).
- [ ] On a phone the keyboard no longer opens by itself on the login page
  (AU-05), and the photo loads quickly on mobile data (D3).
- [ ] Set or change a password: the rules tick as you type, and "Passwords
  match" appears under Repeat (AU-07, AU-12).
- [ ] Open an old or used account link: the card says to ask the school
  administrator or Prime Systems Hub for a new one (AU-10).

## Known limits (left as they were, on purpose)

- Pages for one specific record (a student, a staff member, a message, a
  class's discipline) show the top loading bar rather than a skeleton: a
  skeleton there would weaken the "not found" answer for other schools'
  records.
- Not done because they need changes to how data is read, which this
  redesign did not touch: overdue permissions sorted first (PM-11), photos in
  the student pickers (PM-16), the class teacher on class cards (ST-03), the
  enrol list loading in pieces (CR-05), and the Parent 1 phone check when
  recording from a discipline roster (the server still checks it).
- Low-priority leftovers: budget period chips (SM-21), a Finances error page
  (SM-23), profile photo sizes (SP-10).

## Reporting a problem

For each problem, note: the page, phone or computer (and its width if you
know it), your role, what you did, and what you expected. A screenshot helps.
If it matches an item above, quote its ID.
