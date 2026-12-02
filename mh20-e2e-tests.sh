#!/bin/bash
# ============================================================
# E2E test suite for MH-20 Planned Hikes API
# Run with: bash mh20-e2e-tests.sh [BASE_URL]
# Default BASE_URL=http://localhost:8080
#
# This script starts a fresh local server with a clean database,
# runs all tests, then stops the server when done.
# ============================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/backend"
DEFAULT_PORT=8080

BASE_URL="${1:-http://localhost:${DEFAULT_PORT}}"
COOKIE_FILE=$(mktemp)
SERVER_PID=""
CLEANUP_DONE=false

GREEN='\033[0;32m'; RED='\033[0;31m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'
PASS()  { printf "${GREEN}  ✅ PASS${NC}  %s\n" "$*"; }
FAIL()  { printf "${RED}  ❌ FAIL${NC}  $*\n"; exit 1; }
INFO()  { printf "\n${YELLOW}▶ $*${NC}\n"; }
STEP()  { printf "${CYAN}  ─ $*${NC}\n"; }

cleanup() {
  if [ "$CLEANUP_DONE" = true ]; then return; fi
  CLEANUP_DONE=true
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -f "$COOKIE_FILE"
}
trap cleanup EXIT

# ------------------------------------------------------------------
# PHASE 0 — Reset DB and start fresh server
# ------------------------------------------------------------------
INFO "Resetting PGlite database and starting server"
STEP "Stopping any existing server on port $DEFAULT_PORT"
kill $(lsof -ti:$DEFAULT_PORT) 2>/dev/null || true
sleep 1

STEP "Removing persistent PGlite data (database/pglite/)"
rm -rf "$BACKEND_DIR/database/pglite"

STEP "Starting backend server"
(cd "$BACKEND_DIR" && node src/server.js) &>/tmp/hut-e2e-server.log &
SERVER_PID=$!

# Wait up to 15s for server to be ready
for i in $(seq 1 15); do
  if curl -sf "$BASE_URL/api/health" >/dev/null 2>&1; then
    break
  fi
  if [ "$i" -eq 15 ]; then
    echo "❌ Server did not start within 15s. Check /tmp/hut-e2e-server.log"
    cat /tmp/hut-e2e-server.log 2>/dev/null || true
    exit 1
  fi
  sleep 1
done
PASS "Server healthy on $BASE_URL"

LOGIN_CRED='{"email":"hiker@hut.test","password":"password"}'

# ------------------------------------------------------------------
# PHASE 1 — Login
# ------------------------------------------------------------------
INFO "Login as hiker"
HTTP=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "$LOGIN_CRED" -c "$COOKIE_FILE" -b "$COOKIE_FILE")
HTTP_CODE=$(echo "$HTTP" | tail -1)
[ "$HTTP_CODE" = "200" ] || FAIL "Login failed with HTTP $HTTP_CODE"
PASS "Logged in, session cookie stored"

# ------------------------------------------------------------------
# Helper: authenticated request wrapper
# ------------------------------------------------------------------
auth_req() {
  local method="$1" path="$2"; shift 2
  curl -s -w "\n%{http_code}" -X "$method" "$BASE_URL$path" \
    -H "Content-Type: application/json" \
    -b "$COOKIE_FILE" "$@"
}

# ======================= CATALOGUE ==============================
INFO "GET /api/hikes/catalogue"
RESP=$(auth_req GET "/api/hikes/catalogue")
BODY_RESP=$(echo "$RESP" | sed '$d')
CODE_RESP=$(echo "$RESP" | tail -1)
[ "$CODE_RESP" = "200" ] || FAIL "catalogue returned HTTP $CODE_RESP"
COUNT=$(echo "$BODY_RESP" | jq 'length')
[ "$COUNT" -ge 1 ] || FAIL "catalogue returned empty array"
PASS "Catalogue has $COUNT predefined hike(s)"

SAMPLE_ID=$(echo "$BODY_RESP" | jq -r '.[0].id')
SAMPLE_DEST=$(echo "$BODY_RESP" | jq -r '.[0].destination')
SAMPLE_PASSEGES=$(echo "$BODY_RESP" | jq -r '.[0].passages | length')
PASS "Sample hike → id=$SAMPLE_ID  destination=\"$SAMPLE_DEST\"  passages=$SAMPLE_PASSEGES"

# ======================= CREATE VALID HIKE ======================
INFO "POST /api/hikes — valid registration"
BODY='{
  "destination": "Banchi di Stalattite",
  "routeDescription": "Salita dal rifugio, traversata cresta, discesa sul versante sud.",
  "departureAt": "2026-12-20T08:30",
  "expectedReturnAt": "2026-12-20T17:00",
  "passagePoints": ["Malga Bassa", "Cima Ovest"]
}'
RESP=$(auth_req POST "/api/hikes" -d "$BODY")
HTTP_CODE=$(echo "$RESP" | tail -1)
JSON=$(echo "$RESP" | sed '$d')
[ "$HTTP_CODE" = "201" ] || FAIL "create returned HTTP $HTTP_CODE — body: $JSON"
HIKE_ID=$(echo "$JSON" | jq -r '.id')
STATUS=$(echo "$JSON" | jq -r '.status')
[ "$HIKE_ID" != "null" ] || FAIL "response missing id field"
[ "$STATUS" = "planned" ] || FAIL "status should be 'planned', got '$STATUS'"
DEP_DATE=$(echo "$JSON" | jq -r '.departureDate')
DEP_TIME=$(echo "$JSON" | jq -r '.departureTime')
RET_DATE=$(echo "$JSON" | jq -r '.returnDate')
RET_TIME=$(echo "$JSON" | jq -r '.returnTime')
PASS "Created hike #$HIKE_ID  ($DEP_DATE $DEP_TIME – $RET_DATE $RET_TIME)"
PASS "Passages: $(echo "$JSON" | jq -c '.passages')"

# ======================= CREATE FROM CATALOGUE ==================
INFO "POST /api/hikes — using catalogue suggestion"
CAT_ENTRY=$(echo "$BODY_RESP" | jq '.[0]')
REF_DEP="2026-12-21T09:00"
REF_RET="2026-12-21T18:00"
BODY2=$(jq -n --argjson cat "$CAT_ENTRY" --arg dep "$REF_DEP" --arg ret "$REF_RET" \
  '{
    destination: $cat.destination,
    routeDescription: $cat.routeDescription,
    departureAt: $dep,
    expectedReturnAt: $ret,
    passagePoints: $cat.passages | map(.name)
  }')
RESP=$(auth_req POST "/api/hikes" -d "$BODY2")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "201" ] || FAIL "catalogue-based create returned HTTP $HTTP_CODE"
HIKE2_ID=$(echo "$RESP" | sed '$d' | jq -r '.id')
PASS "Registered second hike #$HIKE2_ID from catalogue data"

# ======================= LIST MY HIKES ==========================
INFO "GET /api/hikes"
RESP=$(auth_req GET "/api/hikes")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "200" ] || FAIL "list returned HTTP $HTTP_CODE"
COUNT=$(echo "$RESP" | sed '$d' | jq 'length')
[ "$COUNT" -eq 2 ] || FAIL "expected 2 hikes, got $COUNT"
PASS "Got $COUNT hikes (most recent first)"

# ======================= GET BY ID ==============================
INFO "GET /api/hikes/$HIKE_ID"
RESP=$(auth_req GET "/api/hikes/$HIKE_ID")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "200" ] || FAIL "get by id returned HTTP $HTTP_CODE"
ID_FIELD=$(echo "$RESP" | sed '$d' | jq -r '.id')
[ "$ID_FIELD" = "$HIKE_ID" ] || FAIL "returned wrong hike id ($ID_FIELD vs $HIKE_ID)"
PASS "Get-by-id returns matching hike"

# ======================= OVERLAP CHECK ==========================
INFO "POST /api/hikes — overlap should be rejected (409)"
OVERLAP_BODY='{
  "destination": "Sovrapposizione",
  "routeDescription": "Provo di sovrapporre allo stesso giorno.",
  "departureAt": "2026-12-20T10:00",
  "expectedReturnAt": "2026-12-20T19:00",
  "passagePoints": []
}'
RESP=$(auth_req POST "/api/hikes" -d "$OVERLAP_BODY")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "409" ] || FAIL "overlap was allowed (got HTTP $HTTP_CODE, expected 409)"
ERR_MSG=$(echo "$RESP" | sed '$d' | jq -r '.error.message')
PASS "Overlap correctly rejected — $ERR_MSG"

# ======================= NON-OVERLAPPING SAME DAY =================
INFO "POST /api/hikes — adjacent but non-overlapping should be accepted"
ADJACENT='{
  "destination": "Giorno dopo",
  "routeDescription": "Partenza esattamente quando termina la prima.",
  "departureAt": "2026-12-20T17:00",
  "expectedReturnAt": "2026-12-20T20:00",
  "passagePoints": []
}'
RESP=$(auth_req POST "/api/hikes" -d "$ADJACENT")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "201" ] || FAIL "adjacent same-day hike was rejected (HTTP $HTTP_CODE)"
PASS "Adjacent-to-existing-hike accepted (half-open interval boundary correct)"

# ======================= PAST DEPARTURE =========================
INFO "POST /api/hikes — past departure rejected (422)"
PAST_BODY='{
  "destination": "Passato",
  "routeDescription": "Questo è già iniziato.",
  "departureAt": "2020-01-01T08:00",
  "expectedReturnAt": "2020-01-01T12:00",
  "passagePoints": []
}'
RESP=$(auth_req POST "/api/hikes" -d "$PAST_BODY")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "422" ] || FAIL "past departure not rejected (got HTTP $HTTP_CODE, expected 422)"
PASS "Past departure correctly rejected (422 HIKE_TOO_LATE)"

# ======================= RETURN BEFORE DEPARTURE =================
INFO "POST /api/hikes — return before departure rejected (400)"
BACKWARD_BODY='{
  "destination": "Backward",
  "routeDescription": "Rientro prima della partenza.",
  "departureAt": "2026-12-25T10:00",
  "expectedReturnAt": "2026-12-25T09:00",
  "passagePoints": []
}'
RESP=$(auth_req POST "/api/hikes" -d "$BACKWARD_BODY")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "400" ] || FAIL "backward time not rejected (got HTTP $HTTP_CODE, expected 400)"
PASS "Return-before-departure correctly rejected (400 VALIDATION_ERROR)"

# ======================= MISSING FIELDS =========================
INFO "POST /api/hikes — missing required fields rejected (400)"
EMPTY_BODY='{}'
RESP=$(auth_req POST "/api/hikes" -d "$EMPTY_BODY")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "400" ] || FAIL "empty body not rejected (got HTTP $HTTP_CODE, expected 400)"
DETAILS_COUNT=$(echo "$RESP" | sed '$d' | jq '.error.details | length')
[ "$DETAILS_COUNT" -ge 4 ] || FAIL "expected ≥4 field errors, got $DETAILS_COUNT"
PASS "Empty body produces $DETAILS_COUNT validation errors in single 400"

# ======================= BAD TIMESTAMP ==========================
INFO "POST /api/hikes — malformed timestamp rejected (400)"
BAD_TS='{
  "destination": "Bad TS",
  "routeDescription": "Formato orribile.",
  "departureAt": "not-a-timestamp",
  "expectedReturnAt": "2026-12-25T09:00",
  "passagePoints": []
}'
RESP=$(auth_req POST "/api/hikes" -d "$BAD_TS")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "400" ] || FAIL "bad ts not rejected (got HTTP $HTTP_CODE, expected 400)"
PASS "Malformed timestamp correctly rejected (400)"

# ======================= FOREIGN HIKE ID ========================
INFO "GET /api/hikes/999999 — foreign ID should return 404"
RESP=$(auth_req GET "/api/hikes/999999")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "404" ] || FAIL "foreign id not 404 (got HTTP $HTTP_CODE)"
PASS "Foreign/non-existent hike returns 404 NOT_FOUND"

# ======================= UNAUTHENTICATED ========================
INFO "GET /api/hikes without session — 401"
RESP=$(curl -s -w "\n%{http_code}" -X GET "$BASE_URL/api/hikes" -H "Content-Type: application/json")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "401" ] || FAIL "unauthenticated GET returned HTTP $HTTP_CODE, expected 401"
PASS "Unauthenticated request correctly rejected (401 UNAUTHENTICATED)"

# ======================= INVALID PASSAGE POINTS =================
INFO "POST /api/hikes — empty string passage point rejected (400)"
BAD_PASSEGES='{
  "destination": "Bad pass",
  "routeDescription": "Passaggio vuoto.",
  "departureAt": "2026-12-22T08:00",
  "expectedReturnAt": "2026-12-22T16:00",
  "passagePoints": ["ok", "", "also-ok"]
}'
RESP=$(auth_req POST "/api/hikes" -d "$BAD_PASSEGES")
HTTP_CODE=$(echo "$RESP" | tail -1)
[ "$HTTP_CODE" = "400" ] || FAIL "empty passagePoint not rejected (got HTTP $HTTP_CODE, expected 400)"
PASS "Empty passagePoint correctly rejected (400)"

# ======================= SUMMARY ================================
printf "\n${GREEN}✅ Tutti i test passati!${NC}\n"
