# Sample SMS

Examples of every text Prime School Hub sends, as a parent or staff member receives them. Each one was produced by the app's own wording (`lib/messaging/templates.ts`) on 28 November 2026, so it is exactly what would be sent. The school, the names and the phone number are made up.

Every text to a parent ends with `Tel:` and the number of the person who sent it, or a school administrator's number when the sender has none.

## 1. A violation recorded for one student

Sent when "Text Parent 1" is ticked while recording a violation. Always one SMS.

```text
GS Kigali Example: Umunyeshuri Mugisha Eric yandikiwe ikosa: Gukererwa, ku wa 12/11/2026. Amanota yagabanyijwe: 2; asigaje 38/40.
Tel: 0788000000
```

In English: "GS Kigali Example: Student Mugisha Eric was recorded for a violation: Gukererwa (lateness), on 12/11/2026. Points deducted: 2; remaining 38/40."

145 characters, 1 SMS.

## 2. A violation recorded for a whole class

Sent when "Text Parent 1 of each student" is ticked in Record for Class. Each parent receives the same text as in section 1, about their own child and with their own child's remaining points. One SMS per student.

```text
GS Kigali Example: Umunyeshuri Uwase Aline yandikiwe ikosa: Gusakuza mu ishuri, ku wa 12/11/2026. Amanota yagabanyijwe: 3; asigaje 35/40.
Tel: 0788000000
```

153 characters, 1 SMS.

## 3. Points taken from a whole class for a written reason

When the class deduction uses "Another reason", the text names the reason that was written (here "Deliberation"), not a violation.

```text
GS Kigali Example: Umunyeshuri Uwase Aline yandikiwe ikosa: Deliberation, ku wa 12/11/2026. Amanota yagabanyijwe: 5; asigaje 30/40.
Tel: 0788000000
```

147 characters, 1 SMS.

## 4. A corrected text, after a record was edited

Sent when a record is edited and the parent is texted again. It opens with "Ubutumwa bwakosowe" ("corrected message") so the parent reads it as replacing the earlier text. This one may take 2 SMS.

```text
GS Kigali Example: Ubutumwa bwakosowe. Umunyeshuri Mugisha Eric yandikiwe ikosa: Gukererwa, ku wa 12/11/2026. Amanota yagabanyijwe: 1; asigaje 39/40.
Tel: 0788000000
```

165 characters, 2 SMS.

## 5. A violation text that was too long

A standard violation text is never allowed past one SMS. With a long school name, student name and violation, the end is cut and marked "...", and the `Tel:` line is kept. Here the date and the points were lost.

```text
Groupe Scolaire Notre Dame de la Paix Example: Umunyeshuri Ndayishimiye Jean Bosco Emmanuel yandikiwe ikosa: Gusohoka mu kigo nta ruhushya, k...
Tel: 0788000000
```

160 characters, 1 SMS.

## 6. Permission to leave the school

Sent when "Text Parent 1" is ticked while granting a permission, or from the button on the permission afterwards. Always one SMS; if it is too long, the reason is what gets cut.

```text
GS Kigali Example: Uwase Aline yahawe uruhushya 12/11/2026 10:30, agiye kwa muganga. Agaruke 12/11/2026 17:00. Kuko: Kwivuza amenyo
Tel: 0788000000
```

In English: "GS Kigali Example: Uwase Aline was given permission at 12/11/2026 10:30, going to the doctor. To return by 12/11/2026 17:00. Because: dental treatment."

147 characters, 1 SMS.

## 7. A decision below the red line

Sent when "Text Parent 1" is ticked while taking a decision for a student under the school's red line, or from the decision afterwards. Always one SMS. It gives the decision the school chose, its dates if it has any, and the points the student had then. The decision's notes are never sent.

```text
GS Kigali Example: Umunyeshuri Mugisha Eric yafatiwe icyemezo: Gutumiza ababyeyi. Amanota asigaje: 14/40.
Tel: 0788000000
```

In English: "GS Kigali Example: A decision was taken for student Mugisha Eric: Parents summoned. Points remaining: 14/40."

121 characters, 1 SMS.

```text
GS Kigali Example: Umunyeshuri Mugisha Eric yafatiwe icyemezo: Guhagarikwa by'agateganyo, kuva 03/12/2026 kugeza 07/12/2026.
Tel: 0788000000
```

In English: "... a decision was taken: Temporary suspension, from 03/12/2026 to 07/12/2026."

140 characters, 1 SMS. With the points the text would pass one SMS, so their sentence is left out whole rather than cut. Only a text too long even without them is cut and marked "...", as in section 5.

## 8. A message to parents (broadcast)

The school's own words, sent from Messaging. Nothing is cut: a message longer than 3 SMS, number included, is refused until it is shortened.

```text
Babyeyi, inama y'ababyeyi izaba ku wa gatandatu tariki 21 Ugushyingo saa tatu za mugitondo ku ishuri. Murakaza neza.
Tel: 0788000000
```

In English: "Parents, the parents' meeting will be on Saturday 21 November at 9 in the morning at the school. You are welcome."

132 characters, 1 SMS.

## 9. An administrator's own wording for a violation, permission or decision

A school administrator or System Monitor may open "See and edit the SMS" and replace the standard text of section 1, 6 or 7 with their own. It is sent as written, with the `Tel:` line added, and may run to 3 SMS. This is not offered when recording for a whole class.

```text
Mubyeyi wa Mugisha Eric, turabasaba kuza ku ishuri ku wa mbere saa mbiri kugira ngo tuganire ku myitwarire ye.
Tel: 0788000000
```

In English: "Parent of Mugisha Eric, we ask you to come to the school on Monday at 8 to discuss his conduct." (An example of what an administrator might write.)

## 10. Account links, to staff

Sent to a staff member who has only a phone, in English, always one SMS. `[link]` stands for the private part of the address; the real text carries the full link (156 characters as sent).

```text
Prime School Hub account setup: https://primeschoolhub.com/set-password/[link] Valid to 19/11/2026 12:00. Do not share.
```

```text
Prime School Hub password reset: https://primeschoolhub.com/set-password/[link] Valid to 19/11/2026 12:00. Do not share.
```

These carry no `Tel:` line.

## Length and cost

- Dates are written in numbers only, day first with the year: 12/11/2026, and 12/11/2026 17:00 with a time (Kigali time).

- One SMS holds 160 characters. A longer text is split into parts of 153, and each part is charged as one SMS.
- Letters and marks a phone's basic alphabet lacks are made plain before sending ("ê" becomes "e", curly quotes become straight), because a single such character would cut an SMS to 70 characters.
- When the sender and the school's administrators have no phone number on file, the `Tel:` line is left out.
