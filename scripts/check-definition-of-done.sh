#!/usr/bin/env bash
# Walks the ten Definition of Done items end to end against a running server.
#
#   npx next build && npx next start -p 3200
#   BASE=http://127.0.0.1:3200 bash scripts/check-definition-of-done.sh
#
# Items whose *effects* are mutations (creating a class, recording a violation)
# cannot be driven from curl: React encodes Server Action arguments in a wire
# format that needs a browser to produce. Those halves are verified at the data
# layer by prisma/verify-*.mts and are marked MANUAL here, with the exact click
# path to follow.

set -u

BASE="${BASE:-http://127.0.0.1:3200}"
PASSWORD="Password123!"
JAR_DIR="$(mktemp -d)"
trap 'rm -rf "$JAR_DIR"' EXIT

pass=0
fail=0
manual=0

ok() {
  if [ "$2" = "$3" ]; then
    printf '    PASS  %-56s %s\n' "$1" "$2"
    pass=$((pass + 1))
  else
    printf '    FAIL  %-56s got %s, expected %s\n' "$1" "$2" "$3"
    fail=$((fail + 1))
  fi
}

note() {
  printf '    MANUAL  %s\n' "$1"
  manual=$((manual + 1))
}

item() { printf '\n%s\n' "$1"; }

login() {
  local jar="$JAR_DIR/$1.jar"
  rm -f "$jar"
  local csrf
  csrf=$(curl -s -c "$jar" "$BASE/api/auth/csrf" | sed -E 's/.*"csrfToken":"([^"]+)".*/\1/')
  curl -s -o /dev/null -b "$jar" -c "$jar" \
    -H 'Content-Type: application/x-www-form-urlencoded' \
    --data-urlencode "csrfToken=$csrf" \
    --data-urlencode "identifier=$2" \
    --data-urlencode "password=$PASSWORD" \
    --data-urlencode "json=true" \
    "$BASE/api/auth/callback/credentials"
  local found
  found=$(grep -c 'next-auth.session-token' "$jar" 2>/dev/null || true)
  echo "${found:-0}"
}

status() { curl -s -o /dev/null -w '%{http_code}' -b "$JAR_DIR/$1.jar" "$BASE$2"; }
# `<!-- -->` separators are React's, not content — strip them so a match on
# rendered text like "18 / 40" behaves the way it reads on screen.
body() { curl -s -b "$JAR_DIR/$1.jar" "$BASE$2" | sed 's/<!--[^>]*-->//g'; }
present() {
  [ "$(body "$1" "$2" | grep -o "$3" | wc -l | tr -d '[:space:]')" -ge 1 ] && echo yes || echo no
}
absent() {
  [ "$(body "$1" "$2" | grep -o "$3" | wc -l | tr -d '[:space:]')" -eq 0 ] && echo yes || echo no
}

eval "$(node scripts/print-school-ids.mjs)"
eval "$(node scripts/print-rwamagana-ids.mjs)"

echo "Definition of Done — $BASE"

# ---------------------------------------------------------------------------
item "1. Log in"
ok "a school administrator can sign in" "$(login admin admin@kigaliheights.demo)" "1"
ok "the System Monitor can sign in" "$(login monitor monitor@sms.demo)" "1"
ok "a staff member can sign in" "$(login staff staff@kigaliheights.demo)" "1"

# ---------------------------------------------------------------------------
item "2. Enter the System Monitor and see multiple school cards"
ok "the schools view loads" "$(status monitor /system)" "200"
ok "Kigali Heights is listed" "$(present monitor /system 'Kigali Heights Academy')" "yes"
ok "Rwamagana is listed" "$(present monitor /system 'Rwamagana Girls School')" "yes"
ok "Nyamirambo is listed" "$(present monitor /system 'Nyamirambo Primary School')" "yes"
ok "each card links into its school" \
  "$(body monitor /system | grep -o 'href="/schools/[a-z0-9]*"' | sort -u | wc -l | tr -d '[:space:]')" "$SCHOOL_COUNT"

# ---------------------------------------------------------------------------
item "3. Click a school and enter its dashboard"
ok "the dashboard loads" "$(status monitor "/schools/$KIGALI")" "200"
ok "it names the school" "$(present monitor "/schools/$KIGALI" 'Kigali Heights Academy')" "yes"
ok "it shows the current term" "$(present monitor "/schools/$KIGALI" "$KIGALI_TERM")" "yes"
ok "it shows the academic year across both calendar years"   "$(present monitor "/schools/$KIGALI" "$KIGALI_YEAR")" "yes"

# ---------------------------------------------------------------------------
item "4. A card for every built feature; none for the unbuilt ones"
# Unbuilt features were shown as inert "Coming soon" cards until 2026-10-14;
# they are now left out of the dashboard and sidebar until built.
for f in Students Staff Discipline Studies Permissions; do
  ok "$f card present" "$(present admin "/schools/$KIGALI" "$f")" "yes"
done
for f in attendance reports; do
  ok "no $f card or link" "$(absent admin "/schools/$KIGALI" "href=\"/schools/$KIGALI/$f\"")" "yes"
done
ok "Students links through" "$(status admin "/schools/$KIGALI/students")" "200"
ok "Discipline links through" "$(status admin "/schools/$KIGALI/discipline")" "200"
ok "Staff links through (activated ahead of schedule)" "$(status admin "/schools/$KIGALI/staff")" "200"
ok "Permissions links through" "$(status admin "/schools/$KIGALI/permissions")" "200"
ok "Studies links through" "$(status admin "/schools/$KIGALI/studies")" "200"
ok "the dashboard says Coming soon nowhere" "$(absent admin "/schools/$KIGALI" 'Coming soon')" "yes"
# Still routed and authorized, ahead of being built.
ok "the Attendance page is still routed" "$(status admin "/schools/$KIGALI/attendance")" "200"

# ---------------------------------------------------------------------------
item "5. Students: statistics, classes, a class, a student profile"
ok "the students overview loads" "$(status admin "/schools/$KIGALI/students")" "200"
for s in 'Total Students' 'Boys' 'Girls' 'Classes' 'Create Class'; do
  ok "overview shows $s" "$(present admin "/schools/$KIGALI/students" "$s")" "yes"
done
CLASS_ID=$(body admin "/schools/$KIGALI/students" \
  | grep -o 'students/classes/[a-z0-9]*"' | head -1 | sed 's|students/classes/||;s|"||')
ok "a class page opens" "$(status admin "/schools/$KIGALI/students/classes/$CLASS_ID")" "200"
ok "the class lists students" "$(present admin "/schools/$KIGALI/students/classes/$CLASS_ID" 'KHA2026')" "yes"
# Registration and enrolment are separate surfaces: a class page places an
# already-registered student, and new students are registered on the list.
ok "Enrol Student is offered on the class" "$(present admin "/schools/$KIGALI/students/classes/$CLASS_ID" 'Enrol Student')" "yes"
ok "the students list opens" "$(status admin "/schools/$KIGALI/students/list")" "200"
ok "Add Student is offered on the list" "$(present admin "/schools/$KIGALI/students/list" 'Add Student')" "yes"
ok "the list shows enrolment status" "$(present admin "/schools/$KIGALI/students/list" '>Enrolment<')" "yes"
STUDENT_ID=$(body admin "/schools/$KIGALI/students/classes/$CLASS_ID" \
  | grep -o "students/[a-z0-9]\{20,\}\"" | head -1 | sed 's|students/||;s|"||')
ok "a student profile opens" "$(status admin "/schools/$KIGALI/students/$STUDENT_ID")" "200"
ok "the profile shows admission details" "$(present admin "/schools/$KIGALI/students/$STUDENT_ID" 'Admission date')" "yes"
note "Register a student on the list, then enrol them from a class — constraints covered by prisma/verify-students.mts"

# ---------------------------------------------------------------------------
item "6. Discipline: classes with averages, a class sorted lowest first"
ok "the discipline dashboard loads" "$(status admin "/schools/$KIGALI/discipline")" "200"
for s in 'Total Students' 'Average Discipline Points' 'Total Violations' 'Students with Deductions' 'Manage Violations'; do
  ok "dashboard shows $s" "$(present admin "/schools/$KIGALI/discipline" "$s")" "yes"
done
DCLASS=$(body admin "/schools/$KIGALI/discipline" \
  | grep -o 'discipline/classes/[a-z0-9]*"' | head -1 | sed 's|discipline/classes/||;s|"||')
ok "a discipline class page opens" "$(status admin "/schools/$KIGALI/discipline/classes/$DCLASS")" "200"
ORDER=$(body admin "/schools/$KIGALI/discipline/classes/$DCLASS" \
  | node scripts/parse-roster-points.mjs)
SORTED=$(echo "$ORDER" | tr ' ' '\n' | sort -n | tr '\n' ' ')
# Asserted separately: an extraction that silently returns nothing would
# otherwise compare "" with "" and report a pass.
ok "the roster has rows to compare" "$([ -n "$ORDER" ] && echo yes || echo no)" "yes"
ok "the roster is sorted lowest points first" "$(echo "$ORDER" | xargs)" "$(echo "$SORTED" | xargs)"

# ---------------------------------------------------------------------------
item "7. A student's discipline profile"
DSTUDENT=$(body admin "/schools/$KIGALI/discipline/classes/$DCLASS" \
  | grep -o 'discipline/students/[a-z0-9]*"' | head -1 | sed 's|discipline/students/||;s|"||')
ok "the discipline profile opens" "$(status admin "/schools/$KIGALI/discipline/students/$DSTUDENT")" "200"
for s in 'Current points' 'Starting points' 'Total deducted' 'Points Deducted' 'Recorded By' 'Notes'; do
  ok "profile shows $s" "$(present admin "/schools/$KIGALI/discipline/students/$DSTUDENT" "$s")" "yes"
done
ok "the score is shown out of 40" "$(present admin "/schools/$KIGALI/discipline/students/$DSTUDENT" '/ 40')" "yes"

# ---------------------------------------------------------------------------
item "8. Manage violations"
ok "the violations page loads" "$(status admin "/schools/$KIGALI/discipline/violations")" "200"
ok "Add Violation is offered to an administrator" "$(present admin "/schools/$KIGALI/discipline/violations" 'Add Violation')" "yes"
ok "seeded violations are listed" "$(present admin "/schools/$KIGALI/discipline/violations" 'Late to School')" "yes"
ok "staff may view but not configure" "$(absent staff "/schools/$KIGALI/discipline/violations" 'Add Violation')" "yes"
ok "staff may still record against a student" "$(present staff "/schools/$KIGALI/discipline/students/$DSTUDENT" 'Record Violation')" "yes"
note "Add a violation and record it — the deduction is read server-side; covered by prisma/verify-discipline.mts"

# ---------------------------------------------------------------------------
item "9. Start a new term without destroying history"
ok "an administrator is offered the term switcher" "$(present admin "/schools/$KIGALI/discipline" 'Change Term')" "yes"
ok "staff are not" "$(absent staff "/schools/$KIGALI/discipline" 'Change Term')" "yes"
ok "past terms are visible on a profile" "$(present admin "/schools/$KIGALI/discipline/students/$DSTUDENT" 'Across terms')" "yes"
note "Switch term and confirm the previous term's records survive — covered by prisma/verify-discipline.mts"

# ---------------------------------------------------------------------------
item "10. A school administrator cannot reach another school's data"
ok "another school's dashboard" "$(status admin "/schools/$RWAMAGANA")" "404"
ok "another school's students" "$(status admin "/schools/$RWAMAGANA/students")" "404"
ok "another school's staff" "$(status admin "/schools/$RWAMAGANA/staff")" "404"
ok "another school's discipline" "$(status admin "/schools/$RWAMAGANA/discipline")" "404"
ok "their class ID on our students route" "$(status admin "/schools/$KIGALI/students/classes/$RCLS")" "404"
ok "their student ID on our students route" "$(status admin "/schools/$KIGALI/students/$RSTU")" "404"
ok "their class ID on our discipline route" "$(status admin "/schools/$KIGALI/discipline/classes/$RCLS")" "404"
ok "their student ID on our discipline route" "$(status admin "/schools/$KIGALI/discipline/students/$RSTU")" "404"
ok "no Rwamagana data leaks into our school list" "$(absent admin /system 'Rwamagana Girls School')" "yes"
ok "the monitor, by contrast, may reach it" "$(status monitor "/schools/$RWAMAGANA")" "200"

printf '\n%s passed, %s failed, %s manual\n' "$pass" "$fail" "$manual"
[ "$fail" -eq 0 ]
