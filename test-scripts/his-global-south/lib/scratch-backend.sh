#!/bin/zsh
# Runs the backend of this checkout against a SCRATCH database on its own port, with e-mail and SMS switched off.
#   scratch-backend.sh start <scratch-db> [port=3199]     waits until /health answers (NO_WAIT=1 to not wait)
#   scratch-backend.sh stop [port=3199]
#   scratch-backend.sh status [port=3199]
# Overrides (environment): BACKEND_DIR, FRONTEND_URL, BETTER_AUTH_URL, NODE_ENV.
# Each port has its own log and pid file: /tmp/flowmd-scratch-backend-<port>.log / .pid, so several can run side by side.
source "${0:A:h}/env.sh"
CMD="${1:-}"
case "$CMD" in
  start)
    DB="${2:?scratch database name required (see scratch-db.sh create)}"
    is_scratch_db "$DB" || { echo "refusing: '$DB' is not a ${SCRATCH_PREFIX}* scratch database"; exit 2; }
    PORT="${3:-3199}"
    PIDF="/tmp/flowmd-scratch-backend-${PORT}.pid"; LOGF="/tmp/flowmd-scratch-backend-${PORT}.log"
    PGPW="$(pg printenv POSTGRES_PASSWORD)"
    cd "$BACKEND_DIR" || exit 1
    env FRONTEND_URL="${FRONTEND_URL:-http://localhost:8080}" \
        BETTER_AUTH_URL="${BETTER_AUTH_URL:-http://127.0.0.1:$PORT}" \
        BETTER_AUTH_SECRET="scratch-verification-secret" \
        PORT="$PORT" HOST=127.0.0.1 NODE_ENV="${NODE_ENV:-development}" \
        REDIS_URL= SMTP_HOST= SMTP_USER= SMTP_PASS= \
        DATABASE_URL="postgresql://${PG_USER}:${PGPW}@127.0.0.1:${PG_HOST_PORT}/${DB}" \
        nohup node ./node_modules/tsx/dist/cli.mjs src/server.ts > "$LOGF" 2>&1 &
    echo $! > "$PIDF"
    if [[ -n "${NO_WAIT:-}" ]]; then echo "started (not waiting) on port $PORT, log $LOGF"; exit 0; fi
    for i in {1..45}; do
      sleep 2
      [[ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT}/health")" == "200" ]] && { echo "backend up on http://127.0.0.1:${PORT} (db $DB, log $LOGF)"; exit 0; }
    done
    echo "backend did not become healthy; last log lines:"; tail -5 "$LOGF"; exit 1
    ;;
  stop)
    PORT="${2:-3199}"
    case "$PORT" in 3001|8080|5436|6380|5432) echo "refusing: port $PORT belongs to the normal dev stack"; exit 2 ;; esac
    PIDF="/tmp/flowmd-scratch-backend-${PORT}.pid"
    N="$(kill_listener "$PORT" "server.ts")"                         # the node process that serves the port
    [[ -f "$PIDF" ]] && { kill "$(cat "$PIDF")" 2>/dev/null; rm -f "$PIDF"; }   # its wrapper (only THIS port's pid file)
    echo "stopped $N backend process(es) listening on port $PORT"
    ;;
  status)
    PORT="${2:-3199}"
    echo "backend :$PORT -> $(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${PORT}/health")"
    ;;
  *) echo "usage: $0 start <scratch-db> [port] | stop [port] | status [port]"; exit 2 ;;
esac
