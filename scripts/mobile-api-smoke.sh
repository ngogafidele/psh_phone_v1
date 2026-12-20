#!/usr/bin/env bash
# Smoke test for the phone app's API (/api/mobile/v1), run against a LOCAL
# database seeded with prisma/seed.mts (DEMO_ACCOUNTS.md). It records a
# violation and grants and returns a permission, so never point it at
# production. Needs curl and jq, and the app running with MOBILE_TOKEN_SECRET.
#
#   API=http://localhost:3000/api/mobile/v1 scripts/mobile-api-smoke.sh
#
# Each run signs in about six times; the sign-in limit allows ten per 15
# minutes from one address, so restart the dev server between quick re-runs.
set -u
API=${API:-http://localhost:3000/api/mobile/v1}
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS $1"; pass=$((pass+1)); else echo "FAIL $1 (got $2, want $3)"; fail=$((fail+1)); fi; }
req() { # method path token body -> prints "status body"
  local m=$1 p=$2 t=${3:-} b=${4:-}
  local args=(-s -o /tmp/e2e.body -w "%{http_code}" -X "$m" "$API$p" -H "Content-Type: application/json")
  [ -n "$t" ] && args+=(-H "Authorization: Bearer $t")
  [ -n "$b" ] && args+=(--data "$b")
  curl "${args[@]}"
}
login() { req POST /auth/login "" "{\"identifier\":\"$1\",\"password\":\"Password123!\",\"deviceName\":\"Test phone\",\"platform\":\"android\",\"appVersion\":\"1.0.0\"}"; }

s=$(req POST /auth/login "" '{"identifier":"staff@kigaliheights.demo","password":"nope"}'); check "wrong password is 401" "$s" 401
s=$(req GET /me ""); check "no token is 401" "$s" 401
s=$(req GET /me "abc.def.ghi"); check "forged token is 401" "$s" 401

s=$(login staff@kigaliheights.demo); check "staff sign-in" "$s" 200
ACCESS=$(jq -r .accessToken /tmp/e2e.body); REFRESH=$(jq -r .refreshToken /tmp/e2e.body)
SCHOOL=$(jq -r '.schools[0].id' /tmp/e2e.body); ROLE=$(jq -r '.schools[0].role' /tmp/e2e.body)
check "staff has one school, role STAFF" "$(jq '.schools|length' /tmp/e2e.body)-$ROLE" "1-STAFF"
echo "  features: $(jq -c '.schools[0].features' /tmp/e2e.body)"

s=$(req GET /me "$ACCESS"); check "me" "$s" 200
s=$(req GET "/schools/$SCHOOL/students?q=mukamana" "$ACCESS"); check "student search" "$s" 200
STUDENT=$(jq -r '[.students[]|select(.status=="ACTIVE")][0].id' /tmp/e2e.body)
echo "  found $(jq '.students|length' /tmp/e2e.body) students, using $STUDENT"
s=$(req GET "/schools/$SCHOOL/students/$STUDENT" "$ACCESS"); check "student card" "$s" 200
echo "  card: $(jq -c '{name:.student.name,class:.student.className,points:.student.points,canCall:.student.parent1.canCall}' /tmp/e2e.body)"
POINTS_BEFORE=$(jq -r '.student.points.current // "none"' /tmp/e2e.body)

s=$(req GET "/schools/$SCHOOL/violations" "$ACCESS"); check "violations" "$s" 200
VIOLATION=$(jq -r '.violations[0].id' /tmp/e2e.body); MAXPTS=$(jq -r '.violations[0].defaultDeduction' /tmp/e2e.body)
TODAY=$(TZ=Africa/Kigali date +%F)
s=$(req POST "/schools/$SCHOOL/discipline/records" "$ACCESS" "{\"studentId\":\"$STUDENT\",\"violationId\":\"$VIOLATION\",\"occurredAt\":\"$TODAY\",\"pointsDeducted\":$((MAXPTS+1)),\"notifyParent\":false}")
check "too many points refused (422)" "$s" 422; echo "  $(jq -r .error /tmp/e2e.body)"
s=$(req POST "/schools/$SCHOOL/discipline/records" "$ACCESS" "{\"studentId\":\"$STUDENT\",\"violationId\":\"$VIOLATION\",\"occurredAt\":\"$TODAY\",\"pointsDeducted\":1,\"notes\":\"Recorded from the phone API test\",\"notifyParent\":false}")
echo "  record: $s $(jq -c . /tmp/e2e.body)"
if [ "$s" = 201 ]; then check "violation recorded" "$s" 201; else check "violation refused with a reason (no term today?)" "$s" 422; fi

DEP=$(TZ=Africa/Kigali date -d '-5 min' +%Y-%m-%dT%H:%M); RET=$(TZ=Africa/Kigali date -d '+2 hours' +%Y-%m-%dT%H:%M)
s=$(req POST "/schools/$SCHOOL/permissions" "$ACCESS" "{\"studentId\":\"$STUDENT\",\"destination\":\"Hospital\",\"reason\":\"Check-up\",\"departsAt\":\"$DEP\",\"returnsBy\":\"$RET\",\"notifyParent\":false}")
check "permission granted" "$s" 201; PERM=$(jq -r .permissionId /tmp/e2e.body)
s=$(req POST "/schools/$SCHOOL/permissions" "$ACCESS" "{\"studentId\":\"$STUDENT\",\"destination\":\"x\",\"reason\":\"Check-up\",\"departsAt\":\"$RET\",\"returnsBy\":\"$DEP\"}")
check "bad permission refused with field errors" "$s-$(jq -r '.fieldErrors|keys|length>0' /tmp/e2e.body)" "422-true"
s=$(req GET "/schools/$SCHOOL/permissions?status=out" "$ACCESS"); check "list out" "$s" 200
check "new permission is listed as out" "$(jq -r --arg p "$PERM" '[.permissions[]|select(.id==$p)][0].status' /tmp/e2e.body)" "out"
s=$(req POST "/schools/$SCHOOL/permissions/$PERM/return" "$ACCESS"); check "mark returned" "$s" 200
s=$(req POST "/schools/$SCHOOL/permissions/$PERM/return" "$ACCESS"); check "second return refused (409)" "$s" 409

# School isolation: another school's id and records are 404.
s=$(login staff@rwamaganagirls.demo); OTHER_ACCESS=$(jq -r .accessToken /tmp/e2e.body); OTHER=$(jq -r '.schools[0].id' /tmp/e2e.body)
for path in "/schools/$OTHER/students?q=a" "/schools/$OTHER/permissions" "/schools/$OTHER/violations"; do
  s=$(req GET "$path" "$ACCESS"); check "other school GET $path is 404" "$s" 404
done
s=$(req GET "/schools/$SCHOOL/students/$STUDENT" "$OTHER_ACCESS"); check "other school's staff cannot read the student" "$s" 404
s=$(req POST "/schools/$OTHER/permissions/$PERM/return" "$OTHER_ACCESS"); check "other school's permission id is 404" "$s" 404
s=$(req POST "/schools/$OTHER/permissions" "$ACCESS" "{\"studentId\":\"$STUDENT\",\"destination\":\"Home\",\"reason\":\"x y\",\"departsAt\":\"$DEP\",\"returnsBy\":\"$RET\"}"); check "granting in another school is 404" "$s" 404

# Monitor sees every school.
s=$(login monitor@sms.demo); check "monitor sign-in" "$s" 200
check "monitor sees 3 schools" "$(jq '.schools|length' /tmp/e2e.body)" "3"

# Refresh rotation and reuse detection.
s=$(req POST /auth/refresh "" "{\"refreshToken\":\"$REFRESH\"}"); check "refresh" "$s" 200
NEW_ACCESS=$(jq -r .accessToken /tmp/e2e.body); NEW_REFRESH=$(jq -r .refreshToken /tmp/e2e.body)
s=$(req GET /me "$NEW_ACCESS"); check "new access token works" "$s" 200
s=$(req POST /auth/refresh "" "{\"refreshToken\":\"$REFRESH\"}"); check "replayed old refresh token is 401" "$s" 401
s=$(req GET /me "$NEW_ACCESS"); check "replay ended the whole session" "$s" 401
s=$(req POST /auth/refresh "" "{\"refreshToken\":\"$NEW_REFRESH\"}"); check "ended session cannot refresh" "$s" 401

# Sign out.
s=$(login staff@kigaliheights.demo); A2=$(jq -r .accessToken /tmp/e2e.body)
s=$(req POST /auth/logout "$A2"); check "logout" "$s" 200
s=$(req GET /me "$A2"); check "signed-out token is 401" "$s" 401

echo "RESULT pass=$pass fail=$fail"
