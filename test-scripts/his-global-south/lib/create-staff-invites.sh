#!/bin/zsh
# create-staff-invites.sh <scratch-db-name>   -> prints the invite links to open in the browser (the UI must be running on :8080)
source "${0:A:h}/env.sh"
DB="${1:?scratch database name (the one scratch-ui.sh start printed)}"
is_scratch_db "$DB" || { echo "refusing: '$DB' is not a scratch database"; exit 2; }
export BACKEND_DIR
PGPW="$(pg printenv POSTGRES_PASSWORD)"
cd "$BACKEND_DIR" || exit 1
env FRONTEND_URL=http://localhost:8080 BETTER_AUTH_URL=http://localhost:3199 BETTER_AUTH_SECRET=scratch-verification-secret \
    NODE_ENV=development REDIS_URL= SMTP_HOST= SMTP_USER= SMTP_PASS= \
    DATABASE_URL="postgresql://${PG_USER}:${PGPW}@127.0.0.1:${PG_HOST_PORT}/${DB}" \
    node ./node_modules/tsx/dist/cli.mjs "$LIB_DIR/create-staff-invites.mts" 2>&1 | grep -E "^http|refusing|Error"
