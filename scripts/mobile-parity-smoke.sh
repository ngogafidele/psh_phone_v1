#!/usr/bin/env bash
# Parity smoke test for the phone app's generic API (views, actions, files
# under /api/mobile/v1/schools/{id} and /system), run against a LOCAL database
# seeded with prisma/seed.mts. It switches one feature off and back on for a
# demo school, so never point it at production. Needs curl and jq.
#
#   API=http://localhost:3000/api/mobile/v1 scripts/mobile-parity-smoke.sh
set -u
API=${API:-http://localhost:3000/api/mobile/v1}
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS $1"; pass=$((pass+1)); else echo "FAIL $1 (got $2, want $3)"; fail=$((fail+1)); fi; }
get() { curl -s -o /tmp/parity.body -w "%{http_code}" -H "Authorization: Bearer $2" "$API$1"; }
post() { curl -s -o /tmp/parity.body -w "%{http_code}" -X POST -H "Authorization: Bearer $2" -H "Content-Type: application/json" --data "$3" "$API$1"; }
login() {
  curl -s -X POST "$API/auth/login" -H "Content-Type: application/json" -H "X-Forwarded-For: 10.9.$((RANDOM % 250)).$((RANDOM % 250))" \
    --data "{\"identifier\":\"$1\",\"password\":\"Password123!\",\"deviceName\":\"Parity test\",\"platform\":\"android\",\"appVersion\":\"1.0.0\"}" > /tmp/parity.login
  jq -r .accessToken /tmp/parity.login
}

ADMIN=$(login admin@kigaliheights.demo); SCHOOL=$(jq -r '.schools[0].id' /tmp/parity.login)
STAFF=$(login staff@kigaliheights.demo)
MONITOR=$(login monitor@sms.demo)
OTHER=$(jq -r --arg s "$SCHOOL" '[.schools[]|select(.id!=$s)][0].id' /tmp/parity.login)
S="/schools/$SCHOOL"

# Every school view answers the administrator.
get "$S/views/students.overview" "$ADMIN" >/dev/null; CLASS=$(jq -r '.data.classes[0].id' /tmp/parity.body)
get "$S/views/studies.class?classId=$CLASS" "$ADMIN" >/dev/null; SUBJECT=$(jq -r '.data.subjects[0].id' /tmp/parity.body)
get "$S/views/staff.list" "$ADMIN" >/dev/null; STAFFID=$(jq -r '.data.staff[0].id // .data.rows[0].id // empty' /tmp/parity.body)
get "$S/views/students.list" "$ADMIN" >/dev/null; STUDENT=$(jq -r '.data.roster.students[0].id // .data.roster.rows[0].id // empty' /tmp/parity.body)
for view in school dashboard students.overview students.list "students.class?classId=$CLASS" "students.profile?studentId=$STUDENT" \
  staff.list discipline.overview discipline.violations "discipline.class?classId=$CLASS" "discipline.student?studentId=$STUDENT" \
  messaging.overview messaging.compose permissions.list studies.overview "studies.level?level=primary-1" "studies.class?classId=$CLASS" \
  "studies.sheet?classId=$CLASS&subjectId=$SUBJECT" "studies.results?classId=$CLASS" "studies.remarks?classId=$CLASS" "studies.marksheet?classId=$CLASS" \
  timetable.overview "timetable.class?classId=$CLASS" "timetable.bellSchedule?section=primary" settings; do
  check "admin view ${view%%\?*}" "$(get "$S/views/$view" "$ADMIN")" 200
done

# Roles: what the website keeps from staff and administrators stays kept.
check "staff cannot open Settings" "$(get "$S/views/settings" "$STAFF")" 404
check "staff cannot compose messages" "$(get "$S/views/messaging.compose" "$STAFF")" 404
check "admin cannot open Deleted" "$(get "$S/views/deleted" "$ADMIN")" 404
check "monitor opens Deleted" "$(get "$S/views/deleted" "$MONITOR")" 200
check "admin cannot open System" "$(get "/system/views/overview" "$ADMIN")" 404
for view in overview finances "budget?period=sep-dec-2026" invoices support; do
  check "monitor system view ${view%%\?*}" "$(get "/system/views/$view" "$MONITOR")" 200
done

# School isolation: another school's id, and this school's records asked for under it.
check "other school's views are 404" "$(get "/schools/$OTHER/views/dashboard" "$ADMIN")" 404
check "other school's files are 404" "$(get "/schools/$OTHER/files/students/export" "$ADMIN")" 404
check "other school's actions are 404" "$(post "/schools/$OTHER/actions/students.searchStudents" "$ADMIN" '{"args":{"query":"a"}}')" 404
check "a class under the wrong school is 404" "$(get "/schools/$OTHER/views/studies.class?classId=$CLASS" "$MONITOR")" 404
check "unknown view is 404" "$(get "$S/views/nothing.here" "$ADMIN")" 404
check "unknown action is 404" "$(post "$S/actions/nothing.here" "$ADMIN" '{}')" 404
check "inherited names are not actions" "$(post "$S/actions/constructor" "$ADMIN" '{}')" 404

# Files: the website's own PDFs and Excel files.
check "students PDF" "$(get "$S/files/students/export?format=pdf" "$ADMIN")-$(file -b --mime-type /tmp/parity.body)" "200-application/pdf"
check "class marks Excel" "$(get "$S/files/studies/classes/$CLASS/export" "$ADMIN")" 200
check "marks template" "$(get "$S/files/studies/classes/$CLASS/subjects/$SUBJECT/marks-template" "$ADMIN")" 200
check "timetable PDF" "$(get "$S/files/timetable/classes/export?format=pdf" "$ADMIN")" 200
check "staff cannot download invoices" "$(get "$S/files/settings/invoices/download" "$STAFF")" 404
check "monitor contract PDF" "$(get "/system/files/contract" "$MONITOR")" 200

# Actions return the website's own answers, field errors included.
post "$S/actions/students.createStudent" "$ADMIN" '{"fields":{"name":""}}' >/dev/null
check "a bad form returns field errors" "$(jq -r '.result.ok == false and (.result.fieldErrors|length>0)' /tmp/parity.body)" "true"

# Feature switches: a feature switched off disappears from the phone too.
post "/system/actions/schools.setFeatures" "$MONITOR" "{\"fields\":{\"schoolId\":\"$SCHOOL\",\"off\":[\"messaging\"]}}" >/dev/null
check "messaging switched off" "$(jq -r .result.ok /tmp/parity.body)" "true"
check "switched-off feature's view is 404" "$(get "$S/views/messaging.overview" "$ADMIN")" 404
get "$S/views/school" "$ADMIN" >/dev/null
check "switched-off feature leaves the frame" "$(jq -r '[.data.features[]|(.key // .)]|index("messaging")' /tmp/parity.body)" "null"
post "/system/actions/schools.setFeatures" "$MONITOR" "{\"fields\":{\"schoolId\":\"$SCHOOL\",\"off\":[]}}" >/dev/null
check "messaging back on" "$(get "$S/views/messaging.overview" "$ADMIN")" 200

echo "RESULT pass=$pass fail=$fail"
