#!/bin/zsh
# Runs the automatic part of the PR #136 test plan end to end and prints PASS / FAIL for every check.
#   PASSWORD='<demo password>' ./run.sh            # everything (about 8 minutes)
#   PASSWORD='<demo password>' QUICK=1 ./run.sh    # skip the unit-test suites (about 3 minutes)
# It builds its own scratch database and backend (port API_PORT, default 3299, so it can run while the manual-test UI
# from lib/scratch-ui.sh is open on 3199) and drops ONLY what it created. It never changes the main `flowmd` database.
source "${0:A:h}/../../lib/env.sh"
SUITE_DIR="${0:A:h}"
: "${PASSWORD:?set PASSWORD to the dev demo password (DevDemo2026! or FlowMD2026!)}"
API_PORT="${API_PORT:-3299}"
CFG_PORT="${CFG_PORT:-3297}"
DB=""
FAILS=0
ok()  { echo "PASS  $1"; }
bad() { echo "FAIL  $1${2:+  — $2}"; FAILS=$((FAILS+1)); }
run() { # run "<name>" <command...>
  local name="$1"; shift
  local out; out="$("$@" 2>&1)"; local rc=$?
  if [[ $rc -eq 0 ]]; then ok "$name"; else bad "$name" "exit $rc"; echo "$out" | tail -15 | sed 's/^/        /'; fi
}
cleanup() {
  echo; echo "== cleanup =="
  "$LIB_DIR/scratch-backend.sh" stop "$API_PORT" >/dev/null 2>&1
  "$LIB_DIR/scratch-backend.sh" stop "$CFG_PORT" >/dev/null 2>&1
  [[ -n "$DB" ]] && "$LIB_DIR/scratch-db.sh" drop "$DB"
}
trap cleanup EXIT

echo "== 1. Static checks and unit tests =="
if [[ -z "${QUICK:-}" ]]; then
  ( cd "$BACKEND_DIR" && run "backend: tsc -b" npx tsc -b )
  ( cd "$BACKEND_DIR" && run "backend: lint" npm run lint )
  OUT="$(cd "$BACKEND_DIR" && npm test 2>&1)"; echo "$OUT" | sed 's/\x1b\[[0-9;]*m//g' | grep -E "Test Files|Tests " | sed 's/^/        /'
  if echo "$OUT" | grep -qE "Tests .* failed|FAIL "; then bad "backend: npm test"; else ok "backend: npm test"; fi
  ( cd "$PROJECT_DIR" && run "frontend: tsc -b" npx tsc -b )
  OUT="$(cd "$PROJECT_DIR" && npx vitest run src/pages/dashboard 2>&1)"; echo "$OUT" | sed 's/\x1b\[[0-9;]*m//g' | grep -E "Test Files|Tests " | sed 's/^/        /'
  if echo "$OUT" | grep -qE "Tests .* failed"; then bad "frontend: dashboard tests (one test has a 5 s timeout and can fail under load; rerun it alone)"; else ok "frontend: dashboard tests"; fi
else
  echo "(skipped: QUICK=1)"
fi

echo; echo "== 2. Scratch database, fixtures and backend =="
DB="$("$LIB_DIR/scratch-db.sh" create)"
is_scratch_db "$DB" && ok "scratch database $DB" || { bad "scratch database"; DB=""; exit 1; }
run "load dashboard fixtures"   zsh -c "docker exec -i $PG_CONTAINER psql -U $PG_USER -d $DB -v ON_ERROR_STOP=1 -q < '$FIXTURES_DIR/dashboard/visits-and-receipts.sql'"
run "load appointment fixtures" zsh -c "docker exec -i $PG_CONTAINER psql -U $PG_USER -d $DB -v ON_ERROR_STOP=1 -q < '$FIXTURES_DIR/appointments/appointments.sql'"
"$LIB_DIR/scratch-backend.sh" start "$DB" "$API_PORT" >/dev/null && ok "scratch backend answers /health on :$API_PORT" || { bad "scratch backend did not start"; exit 1; }

echo; echo "== 3. Dashboard, indexes, notifications, no-revenue =="
DB="$DB" PASSWORD="$PASSWORD" API="http://127.0.0.1:$API_PORT" node "$SUITE_DIR/checks/verify-scratch.mjs"
[[ $? -eq 0 ]] || FAILS=$((FAILS+1))

echo; echo "== 3b. Average waiting time (destroys the check-in times of this scratch database) =="
run "load waiting-time fixture" zsh -c "docker exec -i $PG_CONTAINER psql -U $PG_USER -d $DB -v ON_ERROR_STOP=1 -q < '$FIXTURES_DIR/dashboard/waiting-time.sql'"
DB="$DB" PASSWORD="$PASSWORD" API="http://127.0.0.1:$API_PORT" node "$SUITE_DIR/checks/verify-waiting-time.mjs"
[[ $? -eq 0 ]] || FAILS=$((FAILS+1))

echo; echo "== 3c. Deep dashboard check: every range x 9 time zones x SQL, day edges, every role, empty organisation =="
run "spread the dates of the demo rows over 45 days" zsh -c "docker exec -i $PG_CONTAINER psql -U $PG_USER -d $DB -v ON_ERROR_STOP=1 -q < '$FIXTURES_DIR/dashboard/range-spread.sql' >/dev/null"
DB="$DB" PASSWORD="$PASSWORD" API="http://127.0.0.1:$API_PORT" node "$SUITE_DIR/checks/verify-dashboard-deep.mjs" | grep -E "^FAIL|^SKIP|DEEP CHECK"
[[ ${pipestatus[1]} -eq 0 ]] || FAILS=$((FAILS+1))

echo; echo "== 4. Migration 073 applies once and is safe to repeat =="
PGPW="$(pg printenv POSTGRES_PASSWORD)"
pg psql -U "$PG_USER" -d "$DB" -q -c "drop index if exists idx_visits_org_created; drop index if exists idx_encounters_org_created; drop index if exists idx_diagnostic_orders_org_created; delete from _migrations where filename='073_dashboard_range_indexes.sql'" >/dev/null
migrate() { ( cd "$BACKEND_DIR" && env FRONTEND_URL=http://localhost:8080 BETTER_AUTH_URL="http://127.0.0.1:$API_PORT" BETTER_AUTH_SECRET=x REDIS_URL= DATABASE_URL="postgresql://${PG_USER}:${PGPW}@127.0.0.1:${PG_HOST_PORT}/${DB}" node ./node_modules/tsx/dist/cli.mjs src/db/migrate.ts 2>&1 ); }
M1="$(migrate)"; M2="$(migrate)"
echo "$M1" | grep -q "apply 073_dashboard_range_indexes.sql" && ok "first run applies 073" || bad "first run applies 073" "$(echo "$M1" | tail -2)"
echo "$M2" | grep -q "skip  073_dashboard_range_indexes.sql" && ok "second run skips 073" || bad "second run skips 073" "$(echo "$M2" | tail -2)"
N="$(pg psql -U "$PG_USER" -d "$DB" -At -c "select count(*) from pg_indexes where indexname in ('idx_visits_org_created','idx_encounters_org_created','idx_diagnostic_orders_org_created')")"
[[ "$N" == "3" ]] && ok "the three 073 indexes exist again" || bad "the three 073 indexes exist again" "found $N"

echo; echo "== 5. Start-up configuration check =="
start_with() { # start_with <FRONTEND_URL value> -> prints RUNNING or EXITED
  NO_WAIT=1 FRONTEND_URL="$1" "$LIB_DIR/scratch-backend.sh" start "$DB" "$CFG_PORT" >/dev/null; sleep 15
  ps -p "$(cat /tmp/flowmd-scratch-backend-${CFG_PORT}.pid)" >/dev/null 2>&1 && echo RUNNING || echo EXITED
  "$LIB_DIR/scratch-backend.sh" stop "$CFG_PORT" >/dev/null; sleep 1
}
[[ "$(start_with 'nope')" == "EXITED" ]] && ok "FRONTEND_URL=nope stops the server" || bad "FRONTEND_URL=nope stops the server"
grep -q "must be an absolute http(s) URL" "/tmp/flowmd-scratch-backend-${CFG_PORT}.log" && ok "...with a message naming the variable" || bad "...with a message naming the variable"
[[ "$(start_with 'ftp://example.com')" == "EXITED" ]] && ok "FRONTEND_URL=ftp://... stops the server" || bad "FRONTEND_URL=ftp://... stops the server"
[[ "$(start_with '   ')" == "RUNNING" ]] && ok "a blank FRONTEND_URL is treated as unset (server starts)" || bad "a blank FRONTEND_URL is treated as unset"
[[ "$(start_with 'http://localhost:8080/review')" == "RUNNING" ]] && ok "FRONTEND_URL with a sub-path is accepted" || bad "FRONTEND_URL with a sub-path is accepted"

echo; echo "== RESULT =="
if [[ $FAILS -eq 0 ]]; then echo "ALL CHECKS PASSED"; else echo "$FAILS group(s) with failures: see the FAIL lines above"; fi
exit $FAILS
