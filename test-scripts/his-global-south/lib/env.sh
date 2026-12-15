# Shared settings for the test tooling. SOURCED by the other scripts (do not run it).
# Resolves every path once, relative to this file, so the scripts work from any directory.
LIB_DIR="${0:A:h}"
TEST_ROOT="${LIB_DIR:h}"                               # test-scripts/his-global-south
HUB_ROOT="${TEST_ROOT:h:h}"                            # AI-orchestrator
PROJECT_DIR="${PROJECT_DIR:-$HUB_ROOT/projects/his-global-south}"
BACKEND_DIR="${BACKEND_DIR:-$PROJECT_DIR/backend}"     # override to test another checkout (e.g. a worktree of origin/preview)
FIXTURES_DIR="$TEST_ROOT/fixtures"

PG_CONTAINER="flowmd-postgres"                         # the dev stack's database container
PG_USER="flowmd"
PG_HOST_PORT=5436                                      # host port of that container
FRONTEND_CONTAINER="flowmd-frontend"                   # the dev stack's frontend container (port 8080)
SCRATCH_PREFIX="flowmd_verify_tmp_"                    # the ONLY database names the fixtures and drop commands accept

pg()   { docker exec "$PG_CONTAINER" "$@"; }           # pg psql -U flowmd -d <db> -c "..."
pgsql() { docker exec -i "$PG_CONTAINER" psql -U "$PG_USER" "$@"; }   # pgsql -d <db> < file.sql
is_scratch_db() { [[ "$1" == ${SCRATCH_PREFIX}* ]]; }

# kill_listener <port> <command pattern>: stops only a process that listens on <port> AND whose command line
# contains <pattern> (e.g. "server.ts", "vite"). Never kills anything else, e.g. Docker's port forwarder on 8080/3001.
kill_listener() {
  local port="$1" pattern="$2" pid killed=0
  for pid in $(lsof -ti "tcp:${port}" -sTCP:LISTEN 2>/dev/null); do
    if ps -p "$pid" -o command= 2>/dev/null | grep -q -- "$pattern"; then kill "$pid" 2>/dev/null && killed=$((killed+1)); fi
  done
  echo "$killed"
}
