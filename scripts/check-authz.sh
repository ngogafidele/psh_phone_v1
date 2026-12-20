#!/usr/bin/env bash
# End-to-end authorization check against a running server.
#
# Exercises the invariant from the spec: a school administrator must not reach
# another school's data by changing the schoolId in the URL.
#
#   npx next build && npx next start -p 3125
#   BASE=http://127.0.0.1:3125 bash scripts/check-authz.sh
#
# School IDs are read from the database, so this follows a re-seed.

set -u

BASE="${BASE:-http://127.0.0.1:3125}"
PASSWORD="Password123!"
JAR_DIR="$(mktemp -d)"
trap 'rm -rf "$JAR_DIR"' EXIT

pass=0
fail=0

ok() {
  if [ "$2" = "$3" ]; then
    printf '  PASS  %-58s %s\n' "$1" "$2"
    pass=$((pass + 1))
  else
    printf '  FAIL  %-58s got %s, expected %s\n' "$1" "$2" "$3"
    fail=$((fail + 1))
  fi
}

# Signs in through the real credentials callback and keeps the session cookie.
login() {
  local jar="$JAR_DIR/$1.jar"
  local email="$2"
  local password="${3:-$PASSWORD}"
  rm -f "$jar"

  local csrf
  csrf=$(curl -s -c "$jar" "$BASE/api/auth/csrf" | sed -E 's/.*"csrfToken":"([^"]+)".*/\1/')

  curl -s -o /dev/null -b "$jar" -c "$jar" \
    -H 'Content-Type: application/x-www-form-urlencoded' \
    --data-urlencode "csrfToken=$csrf" \
    --data-urlencode "identifier=$email" \
    --data-urlencode "password=$password" \
    --data-urlencode "callbackUrl=$BASE/" \
    --data-urlencode "json=true" \
    "$BASE/api/auth/callback/credentials"

  # A session token in the jar means the sign-in took.
  local found
  found=$(grep -c 'next-auth.session-token' "$jar" 2>/dev/null || true)
  echo "${found:-0}"
}

# grep -c counts matching LINES, and the rendered HTML is a single line, so
# occurrences have to be counted with -o.
occurrences() {
  body "$1" "$2" | grep -o "$3" | wc -l | tr -d '[:space:]'
}

# A name appears twice in a response — once in the markup, once in the RSC
# flight payload — so presence is the meaningful assertion, not an exact count.
present() {
  [ "$(occurrences "$1" "$2" "$3")" -ge 1 ] && echo yes || echo no
}

absent() {
  [ "$(occurrences "$1" "$2" "$3")" -eq 0 ] && echo yes || echo no
}

status() {
  curl -s -o /dev/null -w '%{http_code}' -b "$JAR_DIR/$1.jar" "$BASE$2"
}

content_type() {
  curl -s -o /dev/null -w '%{content_type}' -b "$JAR_DIR/$1.jar" "$BASE$2"
}

# Follows redirects only within the app, and reports the final path.
final_path() {
  curl -s -o /dev/null -w '%{url_effective}' -L -b "$JAR_DIR/$1.jar" "$BASE$2" \
    | sed "s|^$BASE||"
}

body() {
  curl -s -b "$JAR_DIR/$1.jar" "$BASE$2"
}

# IDs come from the database, so this survives a re-seed.
eval "$(node scripts/print-school-ids.mjs)"
eval "$(node scripts/print-rwamagana-ids.mjs)"
eval "$(node scripts/print-staff-ids.mjs)"

echo
echo "Unauthenticated"
rm -f "$JAR_DIR/anon.jar"; : > "$JAR_DIR/anon.jar"
ok "root redirects to the login page" "$(final_path anon /)" "/login"
ok "school dashboard redirects to login" "$(final_path anon "/schools/$KIGALI")" "/login"
ok "system page redirects to login" "$(final_path anon /system)" "/login"
ok "support chats are not found signed out" "$(status anon "/schools/$KIGALI/support/messages")" "404"

echo
echo "Credentials"
ok "wrong password is rejected" "$(login bad admin@kigaliheights.demo wrong-password)" "0"
ok "unknown email is rejected" "$(login ghost nobody@nowhere.demo)" "0"
ok "correct credentials are accepted" "$(login kigali admin@kigaliheights.demo)" "1"

echo
echo "School administrator (Kigali Heights)"
ok "reaches own school" "$(status kigali "/schools/$KIGALI")" "200"
ok "CANNOT reach Rwamagana by URL" "$(status kigali "/schools/$RWAMAGANA")" "404"
ok "CANNOT reach Nyamirambo by URL" "$(status kigali "/schools/$NYAMIRAMBO")" "404"
ok "unknown school id is not found" "$(status kigali "/schools/does-not-exist")" "404"

ok "own school reachable directly" "$(status kigali "/schools/$KIGALI")" "200"

echo
echo "Feature routes carrying another school's record IDs"
# A deep route must return a real 404, not a 200 whose body happens to render
# the not-found page: a loading boundary above the guard commits the status
# before notFound() runs, which is how this regressed once already.
ok "another school's class ID is not found" "$(status kigali "/schools/$KIGALI/students/classes/$RCLS")" "404"
ok "another school's student ID is not found" "$(status kigali "/schools/$KIGALI/students/$RSTU")" "404"
ok "an unknown class ID is not found" "$(status kigali "/schools/$KIGALI/students/classes/nope")" "404"
ok "own students overview is reachable" "$(status kigali "/schools/$KIGALI/students")" "200"
ok "another school's staff ID is not found" "$(status kigali "/schools/$KIGALI/staff/$RSTAFF")" "404"
ok "an unknown staff ID is not found" "$(status kigali "/schools/$KIGALI/staff/nope")" "404"
ok "own staff directory is reachable" "$(status kigali "/schools/$KIGALI/staff")" "200"
ok "own staff profile is reachable" "$(status kigali "/schools/$KIGALI/staff/$KSTAFF")" "200"
ok "another school's class ID is not found under discipline" "$(status kigali "/schools/$KIGALI/discipline/classes/$RCLS")" "404"
ok "another school's student ID is not found under discipline" "$(status kigali "/schools/$KIGALI/discipline/students/$RSTU")" "404"
ok "own discipline dashboard is reachable" "$(status kigali "/schools/$KIGALI/discipline")" "200"
# The discipline report PDF (2026-10-22): the current term, or ?term= of the
# school's own; anything of another school's is a 404.
KREPORT="/schools/$KIGALI/discipline/students/$KSTU/report"
# The report's terms are inside the Download menu (2026-10-27), rendered on open.
ok "a student's discipline page offers the PDF report" "$(present kigali "/schools/$KIGALI/discipline/students/$KSTU" 'Download PDF or Excel')" "yes"
ok "the report is a PDF" "$(content_type kigali "$KREPORT")" "application/pdf"
ok "another school's student has no report" "$(status kigali "/schools/$KIGALI/discipline/students/$RSTU/report")" "404"
ok "another school's term gives no report" "$(status kigali "$KREPORT?term=$RTERM")" "404"
ok "an unknown term gives no report" "$(status kigali "$KREPORT?term=nope")" "404"
ok "nor does another school's URL" "$(status kigali "/schools/$RWAMAGANA/discipline/students/$RSTU/report")" "404"
ok "own violations page is reachable" "$(status kigali "/schools/$KIGALI/discipline/violations")" "200"
ok "own permissions list is reachable" "$(status kigali "/schools/$KIGALI/permissions")" "200"
ok "another school's permissions list is not found" "$(status kigali "/schools/$RWAMAGANA/permissions")" "404"
ok "own studies page is reachable" "$(status kigali "/schools/$KIGALI/studies")" "200"
ok "another school's studies page is not found" "$(status kigali "/schools/$RWAMAGANA/studies")" "404"
ok "the studies page offers no subject changes" "$(absent kigali "/schools/$KIGALI/studies" 'Add Subject')" "yes"
# Subjects are added on a level's page. Which levels Kigali offers depends on
# its classification, so the first level linked from its Studies page is used
# (not the page's own download, /studies/export, nor a class under /classes).
KLEVEL=$(curl -s -b "$JAR_DIR/kigali.jar" "$BASE/schools/$KIGALI/studies" | grep -o "/schools/$KIGALI/studies/[a-z0-9-]*" | grep -v -e "/studies/export$" -e "/studies/classes$" | head -1)
ok "the studies page links to its levels" "$([ -n "$KLEVEL" ] && echo yes || echo no)" "yes"
ok "own level page is reachable" "$(status kigali "$KLEVEL")" "200"
ok "an administrator is offered Add Subject on a level" "$(present kigali "$KLEVEL" 'Add Subject')" "yes"
ok "a level that does not exist is not found" "$(status kigali "/schools/$KIGALI/studies/senior-9")" "404"
ok "another school's level page is not found" "$(status kigali "/schools/$RWAMAGANA/studies/senior-1")" "404"

echo
echo "Staff (Kigali Heights)"
ok "staff sign-in accepted" "$(login staff staff@kigaliheights.demo)" "1"
ok "staff reaches own school" "$(status staff "/schools/$KIGALI")" "200"
ok "staff CANNOT reach another school" "$(status staff "/schools/$RWAMAGANA")" "404"
# Support: a user's own chat only, in their own school. The chats of every
# school are the monitors' alone.
ok "staff reach their own support chat" "$(status staff "/schools/$KIGALI/support/messages")" "200"
ok "…and its unread count" "$(status staff "/schools/$KIGALI/support/unread")" "200"
ok "…but none in another school" "$(status staff "/schools/$RWAMAGANA/support/messages")" "404"
ok "…nor its unread count" "$(status staff "/schools/$RWAMAGANA/support/unread")" "404"
ok "an administrator reaches their own support chat" "$(status kigali "/schools/$KIGALI/support/messages")" "200"
ok "an unknown support image is not found" "$(status staff "/schools/$KIGALI/support/images/none")" "404"
ok "…nor through the monitors' route" "$(status staff "/system/support/images/none")" "404"
ok "an administrator CANNOT open the support inbox" "$(status kigali /system/support)" "404"
ok "…or count its waiting chats" "$(status kigali /system/support/waiting)" "404"
ok "staff reach own permissions list" "$(status staff "/schools/$KIGALI/permissions")" "200"
ok "staff can download a discipline report" "$(content_type staff "/schools/$KIGALI/discipline/students/$KSTU/report")" "application/pdf"
# The list of violations, as PDF and Excel (2026-10-27): every member.
ok "staff are offered the violations as PDF or Excel" "$(present staff "/schools/$KIGALI/discipline/violations" 'Download PDF or Excel')" "yes"
ok "staff can download the violations PDF" "$(content_type staff "/schools/$KIGALI/discipline/violations/download")" "application/pdf"
ok "staff can download the violations Excel" "$(content_type staff "/schools/$KIGALI/discipline/violations/export")" "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
ok "another school's violations PDF is not found" "$(status staff "/schools/$RWAMAGANA/discipline/violations/download")" "404"
ok "nor its violations Excel" "$(status staff "/schools/$RWAMAGANA/discipline/violations/export")" "404"
# Adding staff is administrative. The action refuses staff on its own; this
# checks the page does not offer it either.
ok "an administrator is offered Add staff" "$(present kigali "/schools/$KIGALI/staff" 'Add staff')" "yes"
ok "an administrator is offered the staff directory download" "$(present kigali "/schools/$KIGALI/staff" 'Download PDF or Excel')" "yes"
ok "an administrator can download the staff directory PDF" "$(content_type kigali "/schools/$KIGALI/staff/export?format=pdf")" "application/pdf"
ok "staff are NOT offered Add staff" "$(absent staff "/schools/$KIGALI/staff" 'Add staff')" "yes"
# Messaging is for administrators only. Every member sees the staff list, but
# profiles and the export are for administrators and the head teacher. The
# seeded staff login is an ordinary member with no profile of its own.
ok "staff CANNOT open Messaging" "$(status staff "/schools/$KIGALI/messaging")" "404"
ok "staff CANNOT compose a message" "$(status staff "/schools/$KIGALI/messaging/new")" "404"
ok "staff CAN see the staff list" "$(status staff "/schools/$KIGALI/staff")" "200"
ok "the list does not link staff to others' profiles" "$(absent staff "/schools/$KIGALI/staff" "href=\"/schools/$KIGALI/staff/$KSTAFF\"")" "yes"
ok "staff CANNOT open another staff profile" "$(status staff "/schools/$KIGALI/staff/$KSTAFF")" "404"
ok "staff CANNOT export the staff directory" "$(status staff "/schools/$KIGALI/staff/export")" "404"
ok "nor as a PDF" "$(status staff "/schools/$KIGALI/staff/export?format=pdf")" "404"
ok "staff are NOT offered the staff directory download" "$(absent staff "/schools/$KIGALI/staff" 'Download PDF or Excel')" "yes"
ok "the dashboard offers staff no Messaging" "$(absent staff "/schools/$KIGALI" "href=\"/schools/$KIGALI/messaging\"")" "yes"
ok "an administrator still opens Messaging" "$(status kigali "/schools/$KIGALI/messaging")" "200"
# Calling a guardian is for administrators, monitors and the head teacher.
ok "an administrator can call guardians from the roster" "$(present kigali "/schools/$KIGALI/students/list" 'href="tel:')" "yes"
ok "staff get no call links on the roster" "$(absent staff "/schools/$KIGALI/students/list" 'href="tel:')" "yes"
ok "staff CANNOT reach another school's permissions" "$(status staff "/schools/$RWAMAGANA/permissions")" "404"
# Every member sees the levels and their subjects; only administrators,
# monitors and the Director of Studies change them, and the seeded staff
# login is none of these.
ok "staff CAN see the studies page" "$(status staff "/schools/$KIGALI/studies")" "200"
ok "staff are NOT offered Add Subject" "$(absent staff "/schools/$KIGALI/studies" 'Add Subject')" "yes"
ok "staff CAN see a level's subjects" "$(status staff "$KLEVEL")" "200"
ok "staff are NOT offered Add Subject on a level" "$(absent staff "$KLEVEL" 'Add Subject')" "yes"
ok "staff CANNOT reach another school's studies" "$(status staff "/schools/$RWAMAGANA/studies")" "404"

echo
echo "System Monitor"
ok "monitor sign-in accepted" "$(login monitor monitor@sms.demo)" "1"
ok "monitor reaches Kigali Heights" "$(status monitor "/schools/$KIGALI")" "200"
ok "monitor reaches Rwamagana" "$(status monitor "/schools/$RWAMAGANA")" "200"
ok "monitor reaches Nyamirambo" "$(status monitor "/schools/$NYAMIRAMBO")" "200"
ok "a secondary school's studies page lists Senior levels" "$(present monitor "/schools/$RWAMAGANA/studies" 'Senior 1')" "yes"
ok "and no Primary levels" "$(absent monitor "/schools/$RWAMAGANA/studies" 'Primary 1')" "yes"
ok "monitor manages subjects in any school's level" "$(present monitor "/schools/$RWAMAGANA/studies/senior-1" 'Add Subject')" "yes"
ok "a level the school does not teach is not found" "$(status monitor "/schools/$RWAMAGANA/studies/primary-1")" "404"
# TVET trades and modules (2026-12-09): a General Education school's Studies
# keeps its words and has no trades; a TVET school's level page says modules.
ok "a General Education school's Studies has no trades" "$(absent monitor "/schools/$RWAMAGANA/studies" 'Add Trade')" "yes"
ok "and still says subjects, not modules" "$(absent monitor "/schools/$RWAMAGANA/studies/senior-1" 'Add Module')" "yes"

# Marks (2026-10-26), on a Nyamirambo Primary class: every member sees a
# class's marks and results; those who may mark a subject are offered tests.
NMARKS="/schools/$NYAMIRAMBO/studies/classes${NCLS:+/$NCLS}"
ok "fixture: a Nyamirambo class and a subject at its level" "$([ -n "${NCLS:-}" ] && [ -n "${NSUBJ:-}" ] && echo yes || echo no)" "yes"
ok "a class card on Studies opens the class's marks" "$(present monitor "/schools/$NYAMIRAMBO/studies" "$NMARKS")" "yes"
ok "monitor reaches a class's marks" "$(status monitor "$NMARKS")" "200"
ok "…and its results" "$(status monitor "$NMARKS/results")" "200"
ok "…and a subject's mark sheet" "$(status monitor "$NMARKS/subjects/${NSUBJ:-none}")" "200"
ok "monitor is offered Add CAT" "$(present monitor "$NMARKS/subjects/${NSUBJ:-none}" 'Add CAT')" "yes"
ok "monitor is offered Upload marks" "$(present monitor "$NMARKS/subjects/${NSUBJ:-none}" 'Upload marks')" "yes"
ok "a subject of another level has no sheet in this class" "$(status monitor "$NMARKS/subjects/${NOTHERSUBJ:-none}")" "404"
ok "an unknown subject is not found" "$(status monitor "$NMARKS/subjects/no-such-subject")" "404"
ok "an unknown class is not found" "$(status monitor "/schools/$NYAMIRAMBO/studies/classes/no-such-class")" "404"
ok "another school's administrator cannot open the class's marks" "$(status kigali "$NMARKS")" "404"
ok "…its results" "$(status kigali "$NMARKS/results")" "404"
ok "…or its mark sheet" "$(status kigali "$NMARKS/subjects/${NSUBJ:-none}")" "404"
ok "…even under their own school's URL" "$(status kigali "/schools/$KIGALI/studies/classes/${NCLS:-none}")" "404"

# Timetable, stage 1 (2026-12-06): the bell schedule. Every member views;
# the DOS, administrators and monitors edit; anyone else gets a 404 for the
# edit page, as for a section the school does not run.
KTT="/schools/$KIGALI/timetable"
# Kigali's sections depend on its classification (a TVET school has one
# schedule, "school"), so the first section its Timetable page links to is used.
KSECTION=$(curl -s -b "$JAR_DIR/kigali.jar" "$BASE$KTT" | grep -o "$KTT/bell-schedule/[a-z]*" | head -1)
ok "own timetable page is reachable" "$(status kigali "$KTT")" "200"
ok "another school's timetable is not found" "$(status kigali "/schools/$RWAMAGANA/timetable")" "404"
ok "an administrator is offered the bell schedule's edit page" "$([ -n "$KSECTION" ] && echo yes || echo no)" "yes"
ok "own section's bell schedule opens to edit" "$(status kigali "${KSECTION:-$KTT/bell-schedule/none}")" "200"
ok "a section that does not exist is not found" "$(status kigali "$KTT/bell-schedule/senior")" "404"
ok "another school's bell schedule is not found" "$(status kigali "/schools/$RWAMAGANA/timetable/bell-schedule/secondary")" "404"
ok "staff CAN see the timetable" "$(status staff "$KTT")" "200"
ok "staff are NOT offered the edit page" "$(absent staff "$KTT" "$KTT/bell-schedule/")" "yes"
ok "staff CANNOT open the edit page" "$(status staff "${KSECTION:-$KTT/bell-schedule/none}")" "404"
ok "a secondary school has a Secondary schedule" "$(status monitor "/schools/$RWAMAGANA/timetable/bell-schedule/secondary")" "200"
ok "and no Primary one" "$(status monitor "/schools/$RWAMAGANA/timetable/bell-schedule/primary")" "404"

# Timetable, stage 2 (2026-12-06): a class's week. Every member of the
# class's school views it; only the DOS, administrators and monitors are
# offered a period to change. Another school's class is a 404, under either
# school's URL.
NTT="/schools/$NYAMIRAMBO/timetable/classes/${NCLS:-none}"
ok "the timetable lists the class" "$(present monitor "/schools/$NYAMIRAMBO/timetable" "$NTT")" "yes"
ok "monitor reaches a class's timetable" "$(status monitor "$NTT")" "200"
ok "an unknown class's timetable is not found" "$(status monitor "/schools/$NYAMIRAMBO/timetable/classes/no-such-class")" "404"
ok "another school's administrator cannot open the class's timetable" "$(status kigali "$NTT")" "404"
ok "…even under their own school's URL" "$(status kigali "$KTT/classes/${NCLS:-none}")" "404"

# Timetable, stage 3 (2026-12-06): teacher timetables and downloads. Every
# member sees any colleague's week (the class timetables already show who
# teaches what) and downloads it; leave stays with those who arrange cover.
# A staff member of another school is a 404, under either school's URL.
XLSX="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
ok "own school's teacher timetable is reachable" "$(status kigali "$KTT/teachers/$KSTAFF")" "200"
ok "monitor reaches a teacher timetable" "$(status monitor "$KTT/teachers/$KSTAFF")" "200"
ok "staff CAN see a colleague's timetable" "$(status staff "$KTT/teachers/$KSTAFF")" "200"
ok "an unknown teacher is not found" "$(status kigali "$KTT/teachers/no-such-teacher")" "404"
ok "another school's teacher is not found under its URL" "$(status kigali "/schools/$NYAMIRAMBO/timetable/teachers/$KSTAFF")" "404"
ok "…nor under another school's URL, even for a monitor" "$(status monitor "/schools/$RWAMAGANA/timetable/teachers/$KSTAFF")" "404"
ok "a teacher timetable downloads as PDF" "$(content_type kigali "$KTT/teachers/$KSTAFF/export?format=pdf")" "application/pdf"
ok "…and as Excel" "$(content_type kigali "$KTT/teachers/$KSTAFF/export")" "$XLSX"
ok "another school's teacher timetable does not download" "$(status monitor "/schools/$RWAMAGANA/timetable/teachers/$KSTAFF/export")" "404"
ok "every class's timetable downloads as PDF" "$(content_type kigali "$KTT/classes/export?format=pdf")" "application/pdf"
ok "…and as Excel" "$(content_type kigali "$KTT/classes/export")" "$XLSX"
ok "every teacher's timetable downloads as PDF" "$(content_type kigali "$KTT/teachers/export?format=pdf")" "application/pdf"
ok "…and as Excel" "$(content_type kigali "$KTT/teachers/export")" "$XLSX"
ok "staff CAN download every teacher's timetable" "$(content_type staff "$KTT/teachers/export?format=pdf")" "application/pdf"
ok "another school's timetables do not download" "$(status kigali "/schools/$RWAMAGANA/timetable/classes/export")" "404"
ok "another school's class timetable does not download" "$(status kigali "$NTT/export")" "404"
ok "…even under their own school's URL" "$(status kigali "$KTT/classes/${NCLS:-none}/export?format=pdf")" "404"
ok "staff are NOT shown the lessons needing cover" "$(absent staff "$KTT" 'Lessons needing cover')" "yes"
ok "Nyamirambo staff sign-in accepted" "$(login nystaff staff@nyamiramboprimary.demo)" "1"
ok "staff CAN see a class's marks" "$(status nystaff "$NMARKS")" "200"
ok "staff CAN see a mark sheet" "$(status nystaff "$NMARKS/subjects/${NSUBJ:-none}")" "200"
ok "staff who do not teach it see it read only" "$(present nystaff "$NMARKS/subjects/${NSUBJ:-none}" 'You can view these marks.')" "yes"
ok "…and are NOT offered Add CAT" "$(absent nystaff "$NMARKS/subjects/${NSUBJ:-none}" 'Add CAT')" "yes"
ok "staff CAN see a class's timetable" "$(status nystaff "$NTT")" "200"
ok "…but are NOT offered a period to change" "$(absent nystaff "$NTT" 'Add a lesson')" "yes"
# A class's discipline as PDF beside its Excel (2026-10-27): every member.
NDISC="/schools/$NYAMIRAMBO/discipline/classes/${NCLS:-none}"
ok "staff are offered a class's discipline download" "$(present nystaff "$NDISC" 'Download PDF or Excel')" "yes"
ok "staff can download a class's discipline PDF" "$(content_type nystaff "$NDISC/export?format=pdf")" "application/pdf"
ok "and its Excel" "$(content_type nystaff "$NDISC/export")" "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
ok "another school's class discipline PDF is not found" "$(status nystaff "/schools/$KIGALI/discipline/classes/${NCLS:-none}/export?format=pdf")" "404"
ok "Nyamirambo administrator sign-in accepted" "$(login nyadmin admin@nyamiramboprimary.demo)" "1"
# A violation for a whole class (2026-11-12): administrators and monitors.
ok "staff are NOT offered Record for Class" "$(absent nystaff "$NDISC" 'Record for class')" "yes"
ok "an administrator is offered Record for Class" "$(present nyadmin "$NDISC" 'Record for class')" "yes"
ok "the monitor is offered Record for Class" "$(present monitor "$NDISC" 'Record for class')" "yes"
ok "an administrator is offered Add CAT" "$(present nyadmin "$NMARKS/subjects/${NSUBJ:-none}" 'Add CAT')" "yes"

ok "monitor sees Kigali Heights" "$(present monitor /system 'Kigali Heights Academy')" "yes"
ok "monitor sees Rwamagana" "$(present monitor /system 'Rwamagana Girls School')" "yes"
ok "monitor sees Nyamirambo" "$(present monitor /system 'Nyamirambo Primary School')" "yes"
ok "monitor can reset administrators' passwords" "$(present monitor /system 'Reset password')" "yes"
ok "monitor can add System Monitors" "$(present monitor /system 'Add System Monitor')" "yes"
# The system's finances (2026-10-26) have their own page, /system/finances
# (2026-10-29), under the /system layout, so they are closed to school users
# with it (checked below); the actions check for themselves.
ok "monitor is offered the finances page" "$(present monitor /system 'href="/system/finances"')" "yes"
ok "the finances are no longer on /system" "$(absent monitor /system 'Record revenue')" "yes"
ok "monitor reaches the finances" "$(status monitor /system/finances)" "200"
ok "monitor reaches the support inbox" "$(status monitor /system/support)" "200"
ok "monitor can count waiting chats" "$(status monitor /system/support/waiting)" "200"
ok "monitor has no support chat of their own in a school" "$(status monitor "/schools/$KIGALI/support/messages")" "404"
ok "monitor can add a cost" "$(present monitor /system/finances 'Add cost')" "yes"
ok "monitor can record revenue" "$(present monitor /system/finances 'Record revenue')" "yes"
# Budgets (2026-11-16): one page per four-month period, from Sep-Dec 2026 to
# a year ahead. An unknown or out-of-range period is the not-found page (its
# status is 200 because the page streams behind loading.tsx, so the body is
# checked instead).
ok "monitor is offered the budgets" "$(present monitor /system/finances 'href="/system/finances/budgets"')" "yes"
month=$((10#$(date -u +%m)))
if [ "$month" -ge 9 ]; then now_period="sep-dec"; elif [ "$month" -le 4 ]; then now_period="jan-apr"; else now_period="may-aug"; fi
ok "budgets open on the current period" "$(final_path monitor /system/finances/budgets)" "/system/finances/budgets/$now_period-$(date -u +%Y)"
ok "monitor reaches a period's budget" "$(status monitor /system/finances/budgets/sep-dec-2026)" "200"
ok "monitor can plan a cost" "$(present monitor /system/finances/budgets/sep-dec-2026 'Plan a cost')" "yes"
ok "monitor can expect revenue" "$(present monitor /system/finances/budgets/sep-dec-2026 'Expect revenue')" "yes"
ok "a budget a year ahead opens" "$(present monitor /system/finances/budgets/sep-dec-2027 'Plan a cost')" "yes"
ok "no budget before Sep-Dec 2026" "$(absent monitor /system/finances/budgets/may-aug-2026 'Plan a cost')" "yes"
ok "no budget more than a year ahead" "$(absent monitor /system/finances/budgets/sep-dec-2090 'Plan a cost')" "yes"
ok "no budget for a made-up period" "$(absent monitor /system/finances/budgets/dec-sep-2026 'Plan a cost')" "yes"
# A budget's downloads (stage 3): a Route Handler, so it refuses for itself.
ok "monitor is offered a budget's downloads" "$(present monitor /system/finances/budgets/sep-dec-2026 'Download PDF or Excel')" "yes"
ok "monitor downloads a budget as Excel" "$(content_type monitor /system/finances/budgets/sep-dec-2026/export)" "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
ok "monitor downloads a budget as PDF" "$(content_type monitor '/system/finances/budgets/sep-dec-2026/export?format=pdf')" "application/pdf"
ok "no download for a period that cannot be budgeted" "$(status monitor /system/finances/budgets/sep-dec-2090/export)" "404"
ok "a staff profile without a login offers no reset" "$(absent kigali "/schools/$KIGALI/staff/$KSTAFF" 'Reset password')" "yes"

echo
echo "Downloads on every page, PDF and Excel, as each viewer sees the page (2026-10-27)"
XLSX="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
ok "staff are offered the dashboard download" "$(present staff "/schools/$KIGALI" 'Download PDF or Excel')" "yes"
ok "staff can download the dashboard PDF" "$(content_type staff "/schools/$KIGALI/export?format=pdf")" "application/pdf"
ok "and its Excel" "$(content_type staff "/schools/$KIGALI/export")" "$XLSX"
ok "another school's dashboard download is not found" "$(status staff "/schools/$RWAMAGANA/export?format=pdf")" "404"
ok "staff are offered the Students overview download" "$(present staff "/schools/$KIGALI/students" 'Download PDF or Excel')" "yes"
ok "staff can download the Students overview PDF" "$(content_type staff "/schools/$KIGALI/students/export?format=pdf")" "application/pdf"
ok "staff are offered a student profile download" "$(present staff "/schools/$KIGALI/students/$KSTU" 'Download PDF or Excel')" "yes"
ok "staff can download a student profile PDF" "$(content_type staff "/schools/$KIGALI/students/$KSTU/export?format=pdf")" "application/pdf"
ok "and its Excel" "$(content_type staff "/schools/$KIGALI/students/$KSTU/export")" "$XLSX"
ok "a student through another school's URL is not found" "$(status staff "/schools/$RWAMAGANA/students/$KSTU/export?format=pdf")" "404"
ok "staff are offered the Discipline dashboard download" "$(present staff "/schools/$KIGALI/discipline" 'Download PDF or Excel')" "yes"
ok "staff can download the Discipline dashboard PDF" "$(content_type staff "/schools/$KIGALI/discipline/export?format=pdf")" "application/pdf"
ok "staff can download the permissions log PDF" "$(content_type staff "/schools/$KIGALI/permissions/export?format=pdf")" "application/pdf"
ok "filtered by status" "$(content_type staff "/schools/$KIGALI/permissions/export?status=returned&format=pdf")" "application/pdf"
ok "and its Excel" "$(content_type staff "/schools/$KIGALI/permissions/export")" "$XLSX"
ok "another school's permissions download is not found" "$(status staff "/schools/$RWAMAGANA/permissions/export")" "404"
ok "staff are offered the Studies download" "$(present staff "/schools/$KIGALI/studies" 'Download PDF or Excel')" "yes"
ok "staff can download the Studies PDF" "$(content_type staff "/schools/$KIGALI/studies/export?format=pdf")" "application/pdf"
ok "and a level's subjects" "$(content_type staff "${KLEVEL:-/none}/export?format=pdf")" "application/pdf"
ok "a level the school does not teach is not found" "$(status staff "/schools/$KIGALI/studies/senior-9/export")" "404"
# Reports are for who manages Studies (2026-12-16): administrators, monitors,
# the DOS and Studies managers. Other staff see the pages but download none of
# them, and a mark sheet only when they may mark the subject.
ok "staff who do not manage Studies cannot download a class's marks" "$(status nystaff "$NMARKS/export?format=pdf")" "404"
ok "…its results" "$(status nystaff "$NMARKS/results/export?format=pdf")" "404"
ok "…its marksheet" "$(status nystaff "$NMARKS/marksheet/export?format=pdf")" "404"
ok "…its report cards" "$(status nystaff "$NMARKS/report-cards?period=annual")" "404"
ok "…or a mark sheet they only view" "$(status nystaff "$NMARKS/subjects/${NSUBJ:-none}/export?format=pdf")" "404"
ok "nor its Excel" "$(status nystaff "$NMARKS/subjects/${NSUBJ:-none}/export")" "404"
ok "they still see the results page" "$(status nystaff "$NMARKS/results")" "200"
ok "…with no Download or report cards on it" "$(absent nystaff "$NMARKS/results" 'Download PDF or Excel')" "yes"
ok "…and the marksheet page, with no Download" "$(absent nystaff "$NMARKS/marksheet" 'Download PDF or Excel')" "yes"
ok "the monitor downloads a class's marks" "$(content_type monitor "$NMARKS/export?format=pdf")" "application/pdf"
ok "…its results" "$(content_type monitor "$NMARKS/results/export?format=pdf")" "application/pdf"
ok "…its marksheet" "$(content_type monitor "$NMARKS/marksheet/export?format=pdf")" "application/pdf"
ok "…its report cards" "$(content_type monitor "$NMARKS/report-cards?period=annual")" "application/pdf"
ok "…and a mark sheet" "$(content_type monitor "$NMARKS/subjects/${NSUBJ:-none}/export")" "$XLSX"
ok "staff who only view a mark sheet are not offered Upload marks" "$(absent nystaff "$NMARKS/subjects/${NSUBJ:-none}" 'Upload marks')" "yes"
ok "but not its marks upload template, which is for who may mark it" "$(status nystaff "$NMARKS/subjects/${NSUBJ:-none}/marks-template")" "404"
ok "the monitor gets the marks upload template" "$(content_type monitor "$NMARKS/subjects/${NSUBJ:-none}/marks-template")" "$XLSX"
ok "another school's administrator cannot get it" "$(status kigali "$NMARKS/subjects/${NSUBJ:-none}/marks-template")" "404"
ok "a marks template through another school's URL is not found" "$(status monitor "/schools/$KIGALI/studies/classes/${NCLS:-none}/subjects/${NSUBJ:-none}/marks-template")" "404"
ok "another school's class marks are not found" "$(status staff "/schools/$KIGALI/studies/classes/${NCLS:-none}/export")" "404"
ok "an administrator is offered a staff profile download" "$(present kigali "/schools/$KIGALI/staff/$KSTAFF" 'Download PDF or Excel')" "yes"
ok "an administrator can download a staff profile PDF" "$(content_type kigali "/schools/$KIGALI/staff/$KSTAFF/export?format=pdf")" "application/pdf"
ok "and its Excel" "$(content_type kigali "/schools/$KIGALI/staff/$KSTAFF/export")" "$XLSX"
ok "staff CANNOT download a colleague's profile" "$(status staff "/schools/$KIGALI/staff/$KSTAFF/export?format=pdf")" "404"
ok "an administrator is offered the Messaging download" "$(present kigali "/schools/$KIGALI/messaging" 'Download PDF or Excel')" "yes"
ok "an administrator can download Messaging as a PDF" "$(content_type kigali "/schools/$KIGALI/messaging/export?format=pdf")" "application/pdf"
ok "and as Excel" "$(content_type kigali "/schools/$KIGALI/messaging/export")" "$XLSX"
ok "staff CANNOT download Messaging" "$(status staff "/schools/$KIGALI/messaging/export?format=pdf")" "404"
ok "the monitor can download the Deleted page" "$(content_type monitor "/schools/$KIGALI/deleted/export?format=pdf")" "application/pdf"
ok "an administrator CANNOT" "$(status kigali "/schools/$KIGALI/deleted/export")" "404"

echo
echo "The System Monitor view is closed to school users"
# /system is the whole estate. A school administrator must not reach it, and
# must not merely be redirected away from it — the page should not resolve.
ok "a school administrator is refused /system" "$(status kigali /system)" "404"
ok "a staff member is refused /system" "$(status staff /system)" "404"
ok "the monitor still reaches /system" "$(status monitor /system)" "200"
ok "a school administrator is refused the finances" "$(status kigali /system/finances)" "404"
ok "a staff member is refused the finances" "$(status staff /system/finances)" "404"
ok "a signed-out visitor is sent to sign in" "$(final_path anon /system/finances)" "/login"
ok "a school administrator is refused the budgets" "$(status kigali /system/finances/budgets/sep-dec-2026)" "404"
ok "a staff member is refused the budgets" "$(status staff /system/finances/budgets/sep-dec-2026)" "404"
ok "a signed-out visitor is sent to sign in from a budget" "$(final_path anon /system/finances/budgets/sep-dec-2026)" "/login"
ok "a school administrator is refused the budgets' entry" "$(status kigali /system/finances/budgets)" "404"
ok "a signed-out visitor is sent to sign in from the budgets' entry" "$(final_path anon /system/finances/budgets)" "/login"
ok "a school administrator is refused a budget's Excel" "$(status kigali /system/finances/budgets/sep-dec-2026/export)" "404"
ok "a staff member is refused a budget's PDF" "$(status staff '/system/finances/budgets/sep-dec-2026/export?format=pdf')" "404"
ok "a signed-out visitor is refused a budget's Excel" "$(status anon /system/finances/budgets/sep-dec-2026/export)" "404"
# The blank service agreement is a Route Handler, so the /system layout's
# guard does not cover it; the route has to refuse school users itself.
ok "the monitor downloads the service agreement" "$(status monitor /system/contract)" "200"
ok "the monitor is offered the agreement" "$(present monitor /system 'href="/system/contract"')" "yes"
ok "a school administrator cannot download it" "$(status kigali /system/contract)" "404"
ok "a staff member cannot download it" "$(status staff /system/contract)" "404"
ok "nor can a signed-out visitor" "$(status anon /system/contract)" "404"
# There is no cross-school page for school users at all — not /system, and
# not a scoped list either. Signing in drops them straight into a school.
ok "no school list exists for an administrator" "$(status kigali /schools)" "404"
ok "no school list exists for staff" "$(status staff /schools)" "404"
ok "not even for the monitor" "$(status monitor /schools)" "404"
ok "an administrator lands straight in their school" "$(final_path kigali /)" "/schools/$KIGALI"
ok "the monitor still lands on the system view" "$(final_path monitor /)" "/system"

echo
echo "A school user has no way out; a monitor does"
# A school user lives in the workspace and has no cross-school page to reach,
# so nothing there should link to one. A monitor is only passing through, and
# keeps a labelled way back to the estate view.
ok "no /system link on the dashboard" "$(absent kigali "/schools/$KIGALI" 'href="/system"')" "yes"
ok "no /schools link on the dashboard" "$(absent kigali "/schools/$KIGALI" 'href="/schools"')" "yes"
ok "no /system link on a feature page" "$(absent kigali "/schools/$KIGALI/students" 'href="/system"')" "yes"
ok "no /schools link on a feature page" "$(absent kigali "/schools/$KIGALI/students" 'href="/schools"')" "yes"
# The monitor is passing through the school rather than living in it, so the
# way back to the estate view is theirs alone.
ok "a monitor DOES get a link back to /system" "$(present monitor "/schools/$KIGALI" 'href="/system"')" "yes"
ok "and it is labelled, not an unlabelled icon" "$(present monitor "/schools/$KIGALI" 'All schools')" "yes"
ok "and on a feature page too" "$(present monitor "/schools/$KIGALI/students" 'href="/system"')" "yes"
ok "still none for staff" "$(absent staff "/schools/$KIGALI" 'href="/system"')" "yes"
ok "links to pages within the school still work" "$(present kigali "/schools/$KIGALI" "href=\"/schools/$KIGALI/students\"")" "yes"

echo
echo "Importing students from Excel is for System Monitors only"
ok "an administrator is NOT offered Import Excel" "$(absent kigali "/schools/$KIGALI/students/list" 'Import from Excel')" "yes"
ok "nor are staff" "$(absent staff "/schools/$KIGALI/students/list" 'Import from Excel')" "yes"
ok "the monitor IS offered Import Excel" "$(present monitor "/schools/$KIGALI/students/list" 'Import from Excel')" "yes"
ok "an administrator cannot download the template" "$(status kigali "/schools/$KIGALI/students/import/template")" "404"
ok "nor can staff" "$(status staff "/schools/$KIGALI/students/import/template")" "404"
ok "the monitor downloads the template" "$(status monitor "/schools/$KIGALI/students/import/template")" "200"
ok "an administrator is NOT offered Import Excel on a class" "$(absent kigali "/schools/$KIGALI/students/classes/$KCLS" 'Import from Excel')" "yes"
ok "the monitor IS offered Import Excel on a class" "$(present monitor "/schools/$KIGALI/students/classes/$KCLS" 'Import from Excel')" "yes"

echo
echo "Features a System Monitor switched off for one school"
# Kigali Heights gets Staff, Discipline, Permissions, Studies, Messaging and
# Reports switched off for the length of this block. Its users get a 404 for
# every page and export of those features. The monitor can still open them by
# URL, but is not offered them on the dashboard or sidebar either.
eval "$(node scripts/switched-off-features.mjs off)"
ok "fixture switched features off" "${SWITCHED_OFF:-}" "staff discipline permissions studies messaging reports"
ok "an administrator still reaches the dashboard" "$(status kigali "/schools/$KIGALI")" "200"
ok "and Students, which is always on" "$(status kigali "/schools/$KIGALI/students")" "200"
ok "Staff is not found for an administrator" "$(status kigali "/schools/$KIGALI/staff")" "404"
ok "nor a staff profile" "$(status kigali "/schools/$KIGALI/staff/$KSTAFF")" "404"
ok "nor the staff export" "$(status kigali "/schools/$KIGALI/staff/export")" "404"
ok "nor the staff PDF" "$(status kigali "/schools/$KIGALI/staff/export?format=pdf")" "404"
ok "Discipline is not found" "$(status kigali "/schools/$KIGALI/discipline")" "404"
ok "nor its violations page" "$(status kigali "/schools/$KIGALI/discipline/violations")" "404"
ok "nor the violations PDF" "$(status kigali "/schools/$KIGALI/discipline/violations/download")" "404"
ok "nor the violations Excel" "$(status kigali "/schools/$KIGALI/discipline/violations/export")" "404"
ok "nor a discipline report" "$(status kigali "/schools/$KIGALI/discipline/students/$KSTU/report")" "404"
ok "nor the Discipline dashboard download" "$(status kigali "/schools/$KIGALI/discipline/export?format=pdf")" "404"
ok "nor a staff profile download" "$(status kigali "/schools/$KIGALI/staff/$KSTAFF/export")" "404"
ok "Permissions is not found" "$(status kigali "/schools/$KIGALI/permissions")" "404"
ok "nor its download" "$(status kigali "/schools/$KIGALI/permissions/export?format=pdf")" "404"
ok "Studies is not found" "$(status kigali "/schools/$KIGALI/studies")" "404"
ok "nor its download" "$(status kigali "/schools/$KIGALI/studies/export")" "404"
ok "Messaging is not found" "$(status kigali "/schools/$KIGALI/messaging")" "404"
ok "nor its download" "$(status kigali "/schools/$KIGALI/messaging/export?format=pdf")" "404"
ok "the dashboard download still works" "$(content_type kigali "/schools/$KIGALI/export?format=pdf")" "application/pdf"
ok "nor composing a message" "$(status kigali "/schools/$KIGALI/messaging/new")" "404"
ok "Reports is not found" "$(status kigali "/schools/$KIGALI/reports")" "404"
ok "Attendance, still on, is reachable" "$(status kigali "/schools/$KIGALI/attendance")" "200"
ok "the dashboard does not link to Staff" "$(absent kigali "/schools/$KIGALI" "href=\"/schools/$KIGALI/staff\"")" "yes"
ok "nor to Discipline" "$(absent kigali "/schools/$KIGALI" "href=\"/schools/$KIGALI/discipline\"")" "yes"
ok "nor to Messaging" "$(absent kigali "/schools/$KIGALI" "href=\"/schools/$KIGALI/messaging\"")" "yes"
ok "the sidebar does not offer Studies" "$(absent kigali "/schools/$KIGALI/students" "href=\"/schools/$KIGALI/studies\"")" "yes"
ok "staff are refused Discipline too" "$(status staff "/schools/$KIGALI/discipline")" "404"
ok "and Permissions" "$(status staff "/schools/$KIGALI/permissions")" "404"
ok "the monitor still opens Staff" "$(status monitor "/schools/$KIGALI/staff")" "200"
ok "and the staff export" "$(status monitor "/schools/$KIGALI/staff/export")" "200"
ok "and Discipline" "$(status monitor "/schools/$KIGALI/discipline")" "200"
ok "and Messaging" "$(status monitor "/schools/$KIGALI/messaging")" "200"
ok "and Studies" "$(status monitor "/schools/$KIGALI/studies")" "200"
ok "the monitor's dashboard does not offer Staff" "$(absent monitor "/schools/$KIGALI" "href=\"/schools/$KIGALI/staff\"")" "yes"
ok "nor does the monitor's sidebar offer Studies" "$(absent monitor "/schools/$KIGALI/students" "href=\"/schools/$KIGALI/studies\"")" "yes"
ok "another school still offers the monitor Staff" "$(present monitor "/schools/$RWAMAGANA" "href=\"/schools/$RWAMAGANA/staff\"")" "yes"
ok "the /system card lists what is off" "$(present monitor /system 'Off: Staff')" "yes"
ok "and offers the Features switches" "$(present monitor /system '>Features<')" "yes"
node scripts/switched-off-features.mjs restore > /dev/null
ok "switched back on, Staff is reachable again" "$(status kigali "/schools/$KIGALI/staff")" "200"
ok "and so is Messaging" "$(status kigali "/schools/$KIGALI/messaging")" "200"

echo
echo "Account links open without a session, and opening one uses nothing"
eval "$(node scripts/account-link.mjs create)"
ok "a signed-out visitor can open a link" "$(status anon "$LINK_PATH")" "200"
ok "it offers to set the password" "$(present anon "$LINK_PATH" 'Set password')" "yes"
# Changed 2026-10-22: an account with an email signs in with it, so its link
# shows the email and asks for no username.
ok "it shows an account with an email its email" "$(present anon "$LINK_PATH" "$LINK_EMAIL")" "yes"
ok "and asks it for no username" "$(absent anon "$LINK_PATH" 'name="signInName"')" "yes"
ok "the page sends no Referer" "$(present anon "$LINK_PATH" 'name="referrer" content="no-referrer"')" "yes"
ok "the page is not indexed" "$(present anon "$LINK_PATH" 'noindex')" "yes"
ok "opening it twice leaves it open" "$(node scripts/account-link.mjs open)" "open"
ok "an unknown link gets the neutral page" "$(present anon "/set-password/$(printf 'A%.0s' $(seq 43))" 'This link can no longer be used')" "yes"
ok "a malformed link gets the same page" "$(present anon /set-password/not-a-link 'This link can no longer be used')" "yes"
ok "which does not name anyone" "$(absent anon /set-password/not-a-link "$LINK_EMAIL")" "yes"
ok "the monitor sees the link under System links" "$(present monitor /system "$LINK_PATH")" "yes"
ok "and is offered to delete it" "$(present monitor /system 'Delete the link for Link Holder')" "yes"
ok "a school administrator cannot reach System links" "$(status kigali /system)" "404"
node scripts/account-link.mjs remove > /dev/null

echo
echo "An account with a username signs in with it, not its email"
eval "$(node scripts/account-link.mjs username)"
ok "the username signs in" "$(login named "$NAMED_USERNAME" "$NAMED_PASSWORD")" "1"
ok "in capitals too" "$(login named_caps "$(echo "$NAMED_USERNAME" | tr '[:lower:]' '[:upper:]')" "$NAMED_PASSWORD")" "1"
ok "its email does not" "$(login named_email "$NAMED_EMAIL" "$NAMED_PASSWORD")" "0"
ok "the header shows the username" "$(present named "/schools/$KIGALI" "$NAMED_USERNAME")" "yes"
node scripts/account-link.mjs remove > /dev/null

echo
echo "Deleting is for System Monitors, and a deleted student is gone from every page"
# 2026-10-22. The actions themselves are covered by prisma/verify-deletions.mts;
# here, who is offered them, who reaches the Deleted page, and that the reads
# leave a deleted student out.
ok "the monitor is offered Delete student" "$(present monitor "/schools/$KIGALI/students/$KSTU" 'Delete student')" "yes"
ok "an administrator is not" "$(absent kigali "/schools/$KIGALI/students/$KSTU" 'Delete student')" "yes"
ok "the monitor is offered Delete staff member" "$(present monitor "/schools/$KIGALI/staff/$KSTAFF" 'Delete staff member')" "yes"
ok "an administrator is not" "$(absent kigali "/schools/$KIGALI/staff/$KSTAFF" 'Delete staff member')" "yes"
# Edit details (2026-12-11): administrators and monitors; staff see only their
# own profile, and the action refuses them regardless.
ok "an administrator is offered Edit details on a staff profile" "$(present kigali "/schools/$KIGALI/staff/$KSTAFF" 'Edit details')" "yes"
ok "so is the monitor" "$(present monitor "/schools/$KIGALI/staff/$KSTAFF" 'Edit details')" "yes"
ok "the monitor reaches the Deleted page" "$(status monitor "/schools/$KIGALI/deleted")" "200"
ok "an administrator does not" "$(status kigali "/schools/$KIGALI/deleted")" "404"
ok "nor does staff" "$(status staff "/schools/$KIGALI/deleted")" "404"
ok "the school card links to it" "$(present monitor /system "href=\"/schools/$KIGALI/deleted\"")" "yes"
eval "$(node scripts/soft-deleted.mjs delete "$KSTU")"
ok "fixture deleted a student" "${DELETED_NUMBER:+yes}" "yes"
ok "they are not on the Students List" "$(absent kigali "/schools/$KIGALI/students/list?search=$DELETED_NUMBER" "href=\"/schools/$KIGALI/students/$KSTU\"")" "yes"
ok "their profile is not found" "$(status kigali "/schools/$KIGALI/students/$KSTU")" "404"
ok "nor their discipline page" "$(status kigali "/schools/$KIGALI/discipline/students/$KSTU")" "404"
ok "nor their discipline report" "$(status kigali "/schools/$KIGALI/discipline/students/$KSTU/report")" "404"
ok "even for the monitor" "$(status monitor "/schools/$KIGALI/students/$KSTU")" "404"
ok "they are on the monitor's Deleted page" "$(present monitor "/schools/$KIGALI/deleted" "$DELETED_NUMBER")" "yes"
node scripts/soft-deleted.mjs restore "$KSTU" > /dev/null
ok "restored, their profile is back" "$(status kigali "/schools/$KIGALI/students/$KSTU")" "200"

echo
echo "An account on a temporary password is held at /change-password"
# The account is given a real school membership, so being held back cannot be
# mistaken for an ordinary authorization 404.
eval "$(node scripts/gated-user.mjs create)"
ok "the gated account can sign in" "$(login gated "$GATED_EMAIL" "$GATED_PASSWORD")" "1"
ok "the root page sends it to change the password" "$(final_path gated /)" "/change-password"
ok "its own school is withheld until then" "$(final_path gated "/schools/$KIGALI")" "/change-password"
ok "so is a feature page" "$(final_path gated "/schools/$KIGALI/students")" "/change-password"
ok "the change-password page itself is reachable" "$(status gated /change-password)" "200"
ok "an ungated user is not redirected there" "$(final_path kigali "/schools/$KIGALI")" "/schools/$KIGALI"
node scripts/gated-user.mjs remove > /dev/null

echo
echo "Settings: administrators and System Monitors only (2026-11-09)"
ok "the administrator opens Settings" "$(status kigali "/schools/$KIGALI/settings")" "200"
ok "it shows the profile and the calendar" "$(present kigali "/schools/$KIGALI/settings" 'Academic calendar')" "yes"
ok "and the next-year button" "$(present kigali "/schools/$KIGALI/settings" 'Create next academic year')" "yes"
ok "the administrator's sidebar links to it" "$(present kigali "/schools/$KIGALI/students" "/schools/$KIGALI/settings")" "yes"
ok "staff get a 404" "$(status staff "/schools/$KIGALI/settings")" "404"
ok "staff's sidebar has no Settings link" "$(absent staff "/schools/$KIGALI/students" "/schools/$KIGALI/settings")" "yes"
ok "another school's administrator gets a 404" "$(status kigali "/schools/$NYAMIRAMBO/settings")" "404"
ok "the monitor opens any school's Settings" "$(status monitor "/schools/$NYAMIRAMBO/settings")" "200"
ok "signed out, it goes to the login page" "$(final_path anon "/schools/$KIGALI/settings")" "/login"

echo
echo "Invoices on Settings: the school's own, administrators and monitors only (2026-12-02)"
eval "$(node scripts/invoice-fixture.mjs create)"
KINV="/schools/$KIGALI/settings/invoices/$INVOICE_ID/pdf"
ok "Settings lists the school's invoice" "$(present kigali "/schools/$KIGALI/settings" "$INVOICE_NUMBER")" "yes"
ok "with its PDF link" "$(present kigali "/schools/$KIGALI/settings" "$KINV")" "yes"
ok "the administrator downloads it" "$(content_type kigali "$KINV")" "application/pdf"
ok "a removed invoice is not listed" "$(absent kigali "/schools/$KIGALI/settings" "$REMOVED_INVOICE_ID")" "yes"
ok "nor downloadable" "$(status kigali "/schools/$KIGALI/settings/invoices/$REMOVED_INVOICE_ID/pdf")" "404"
ok "a made-up invoice is a 404" "$(status kigali "/schools/$KIGALI/settings/invoices/does-not-exist/pdf")" "404"
ok "staff get a 404" "$(status staff "$KINV")" "404"
ok "another school's administrator, by its own school, gets a 404" "$(status nyadmin "/schools/$NYAMIRAMBO/settings/invoices/$INVOICE_ID/pdf")" "404"
ok "another school's administrator, by Kigali's URL, gets a 404" "$(status nyadmin "$KINV")" "404"
ok "another school's Settings does not list it" "$(absent nyadmin "/schools/$NYAMIRAMBO/settings" "$INVOICE_NUMBER")" "yes"
ok "the monitor downloads it from the school" "$(content_type monitor "$KINV")" "application/pdf"
ok "the monitor, under another school's URL, gets a 404" "$(status monitor "/schools/$NYAMIRAMBO/settings/invoices/$INVOICE_ID/pdf")" "404"
ok "signed out, a 404" "$(status anon "$KINV")" "404"
ok "the administrator CANNOT open the monitors' PDF route" "$(status kigali "/system/finances/invoices/$INVOICE_ID/pdf")" "404"
# The page streams behind loading.tsx, so its body is checked, not its status.
ok "nor the monitors' Invoices page" "$(absent kigali "/system/finances/invoices" 'New invoice')" "yes"
ok "the monitor is offered the invoices" "$(present monitor /system/finances 'href="/system/finances/invoices"')" "yes"
ok "the monitor's Invoices page lists it" "$(present monitor /system/finances/invoices "$INVOICE_NUMBER")" "yes"
ok "and the monitor's own PDF route serves it" "$(content_type monitor "/system/finances/invoices/$INVOICE_ID/pdf")" "application/pdf"
# The lists as PDF (stage 3; PDF only, no Excel)
KLIST="/schools/$KIGALI/settings/invoices/download"
ok "Settings offers the list as a PDF" "$(present kigali "/schools/$KIGALI/settings" "$KLIST")" "yes"
ok "the administrator downloads the school's list" "$(content_type kigali "$KLIST")" "application/pdf"
ok "the monitor downloads a school's list" "$(content_type monitor "$KLIST")" "application/pdf"
ok "staff get a 404 for the list" "$(status staff "$KLIST")" "404"
ok "another school's administrator gets a 404 for it" "$(status nyadmin "$KLIST")" "404"
ok "signed out, the list is a 404" "$(status anon "$KLIST")" "404"
ok "the monitors' page offers the list as a PDF" "$(present monitor /system/finances/invoices 'href="/system/finances/invoices/download"')" "yes"
ok "the monitor downloads every school's list" "$(content_type monitor /system/finances/invoices/download)" "application/pdf"
ok "filtered by school and status" "$(content_type monitor "/system/finances/invoices/download?school=$KIGALI&status=outstanding")" "application/pdf"
ok "an administrator CANNOT download every school's list" "$(status kigali /system/finances/invoices/download)" "404"
ok "signed out, neither" "$(status anon /system/finances/invoices/download)" "404"
node scripts/invoice-fixture.mjs remove > /dev/null

echo
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
