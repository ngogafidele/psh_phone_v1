# Page override: Students list (and class roster)

Routes: `/schools/[id]/students` (overview: stats + class cards),
`/students/list` (school-wide roster, registration), `/students/classes/[classId]`
(class roster, enrol/drop). Components: `components/students/student-table.tsx`,
`roster-controls.tsx`, `class-card.tsx`, `add-student-dialog.tsx`,
`enroll-student-dialog.tsx`, `drop-student-button.tsx`, `import-students-dialog.tsx`.

**Who and where:** admins and office staff, often on a phone, finding one student
fast ("which class is Uwase in?", "what is her mother's number?") or registering a
new one. Schools have 200–2,000 students.

## Overrides to MASTER

| MASTER rule | Here instead | Why |
| --- | --- | --- |
| Card view shows 1–3 facts | Card shows **name, student number, class, status, and Parent 1 phone (or its warning)** | Parent 1 phone is the most-used fact on a phone and is currently hidden below `md`. |

## Layout

- **Search first.** A full-width search field at the top of the list (name or student number), 44 px, with a clear (×) button. Filters (class, status, gender, enrolment) sit behind a **Filters** button on mobile that opens a bottom sheet, with a count badge when any are set ("Filters · 2"); inline row of selects on desktop. Active filters show as removable chips under the search.
- Result count always visible: "412 students" / "3 of 412 match".
- Primary action on the list page: **Add student**. Secondary: **Import from Excel** (System Monitor only, as now), **Download ▾** (PDF / Excel, honouring filters).
- Desktop table columns: Photo · Name · Student no. · Class · Gender · Parent 1 phone · Status. Mobile card: photo (40 px) + name + status badge / student no. · class / Parent 1 phone line.
- Class roster page: same table component; header shows class name, level, **year**, count / capacity, class teacher. Enrol (primary) and drop (destructive, per row, confirmed).

## Parent 1 phone warnings (the existing `parent1PhoneWarning` rule)

- When there is no Parent 1 phone or it is not a Rwandan mobile, the phone cell/line shows a **warning badge with an icon** (`TriangleAlert`) and the existing words ("No Parent 1 phone", "Parent 1 phone "… " is not a Rwandan mobile").
- On the overview and list, a dismissible-per-visit **callout** summarises: "18 students can't receive SMS: their Parent 1 phone is missing or not a Rwandan mobile. **Show them**" (applies a filter; only if that filter exists or can be expressed with existing query params; otherwise just the count).
- In the add/edit dialog, the phone field validates on blur with the same words, and shows the accepted shape in help text: "Rwandan mobile, e.g. 0788 123 456".

## Status words (keep exact)

Active · Inactive · Graduated · Transferred, and the enrolment state **Not enrolled**
(warning tone). Class capacity **Full** (danger tone) on class cards and in the
enrol dialog's class picker.

## Class cards (overview)

Card per class: name (h3) · level · "34 / 40 students" with a thin capacity bar
(`--primary`, turning `--warning` ≥ 90% and `--danger` at 100%, plus the word
**Full**) · class teacher. Whole card is a link. Grid: 1 col at 360, 2 at `sm`,
3 at `lg`, 4 at `xl`.

## Forms (add / edit student)

Two groups with headings, as now: **Student** (names, gender, date of birth DD/MM/YYYY,
status, photo) and **Parents / guardians** (Parent 1 name + phone first, then Parent 2).
On mobile a bottom sheet with a sticky **Save student** button.

## States

- No students: "No students registered yet. **Add student**" (+ Import for monitors).
- No match: "No students match "uwas". **Clear search**".
- Loading: 8-row skeleton (cards on mobile, rows on desktop).

## Acceptance

- At 360 px a user can search, see a student's class and Parent 1 phone, and tap to call (on the profile) without scrolling sideways.
- Students with an unusable Parent 1 phone are identifiable from the list without opening each one.
