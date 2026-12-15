#!/bin/zsh
# Opens the real UI on top of the fixture data, to test by hand in the browser.
#   scratch-ui.sh start    scratch DB + all fixtures + scratch backend (:3199) + the frontend dev server on :8080
#   scratch-ui.sh stop     stops both, starts the normal dev frontend container again, drops ITS scratch DB only
#   scratch-ui.sh status
# While it runs, http://localhost:8080 is served by this script (the `flowmd-frontend` container is stopped because it
# uses the same port) and everything you click changes the SCRATCH database, never `flowmd`.
source "${0:A:h}/env.sh"
API_PORT="${API_PORT:-3199}"
UI_PID=/tmp/flowmd-scratch-ui.pid; UI_LOG=/tmp/flowmd-scratch-ui.log; UI_DB=/tmp/flowmd-scratch-ui.db

case "${1:-}" in
  start)
    DB="$("$LIB_DIR/scratch-db.sh" create)"; is_scratch_db "$DB" || { echo "could not create the scratch database"; exit 1; }
    echo "$DB" > "$UI_DB"
    for f in dashboard/visits-and-receipts.sql dashboard/range-spread.sql appointments/appointments.sql; do
      pgsql -d "$DB" -v ON_ERROR_STOP=1 -q < "$FIXTURES_DIR/$f" >/dev/null || { echo "fixture $f failed"; exit 1; }
    done
    # localhost (not 127.0.0.1) so the browser treats frontend and API as the same site and keeps the login cookie
    BETTER_AUTH_URL="http://localhost:${API_PORT}" "$LIB_DIR/scratch-backend.sh" start "$DB" "$API_PORT" || exit 1
    docker stop "$FRONTEND_CONTAINER" >/dev/null 2>&1
    cd "$PROJECT_DIR" || exit 1
    nohup env VITE_API_URL="http://localhost:${API_PORT}" VITE_BETTER_AUTH_URL="http://localhost:${API_PORT}" BACKEND_URL="http://localhost:${API_PORT}" npm run dev > "$UI_LOG" 2>&1 &
    echo $! > "$UI_PID"
    for i in {1..30}; do sleep 2; [[ "$(curl -s -o /dev/null -w '%{http_code}' http://localhost:8080/)" == "200" ]] && break; done
    echo "scratch database : $DB"
    echo "UI               : http://localhost:8080   (log $UI_LOG)"
    echo "backend          : http://localhost:${API_PORT}   (log /tmp/flowmd-scratch-backend-${API_PORT}.log)"
    echo "logins           : admin@flowmd.ai (hospital admin), debug@flowmd.ai (reception), test@flowmd.dev — dev demo password"
    echo "when you are done: $0 stop"
    ;;
  stop)
    [[ -f "$UI_PID" ]] && { kill "$(cat "$UI_PID")" 2>/dev/null; rm -f "$UI_PID"; }
    kill_listener 8080 "vite" >/dev/null                              # only a vite on 8080, never Docker's port forwarder
    "$LIB_DIR/scratch-backend.sh" stop "$API_PORT"
    docker start "$FRONTEND_CONTAINER" >/dev/null 2>&1 && echo "normal dev frontend started again"
    DB="$(cat "$UI_DB" 2>/dev/null || cat /tmp/flowmd_scratch_db 2>/dev/null)"      # the second file is what the older script version wrote
    if is_scratch_db "$DB"; then "$LIB_DIR/scratch-db.sh" drop "$DB"; rm -f "$UI_DB"; else echo "no scratch database recorded; nothing dropped"; fi
    ;;
  status)
    echo "UI 8080          : $(curl -s -o /dev/null -w '%{http_code}' http://localhost:8080/)"
    echo "API ${API_PORT}        : $(curl -s -o /dev/null -w '%{http_code}' "http://localhost:${API_PORT}/health")"
    echo "scratch databases: $("$LIB_DIR/scratch-db.sh" list | tr '\n' ' ')"
    ;;
  *) echo "usage: $0 start | stop | status"; exit 2 ;;
esac
