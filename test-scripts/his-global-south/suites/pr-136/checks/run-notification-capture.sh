#!/bin/zsh
# run-notification-capture.sh <scratch-db-name> <out.json>
# Runs the appointment reminder tick and the booking confirmation on a scratch database with a recording transport
# (nothing is sent) and saves what would have been sent. Optional: BACKEND_DIR to run another checkout.
CHECKS_DIR="${0:A:h}"                     # resolved before any cd, so a relative call also works
source "$CHECKS_DIR/../../../lib/env.sh"
DB="${1:?scratch database name}"
is_scratch_db "$DB" || { echo "refusing: '$DB' is not a scratch database"; exit 2; }
OUT="${2:?output json path}"
export BACKEND_DIR
PGPW="$(pg printenv POSTGRES_PASSWORD)"
cd "$BACKEND_DIR" || exit 1
env FRONTEND_URL=http://localhost:8080 BETTER_AUTH_URL=http://127.0.0.1:3199 BETTER_AUTH_SECRET=scratch-verification-secret \
    NODE_ENV=development REDIS_URL= SMTP_HOST= SMTP_USER= SMTP_PASS= \
    DATABASE_URL="postgresql://${PG_USER}:${PGPW}@127.0.0.1:${PG_HOST_PORT}/${DB}" \
    node ./node_modules/tsx/dist/cli.mjs "$CHECKS_DIR/notification-capture.mts" "$OUT" 2>&1 | grep -E "^tick|refusing|Error"
