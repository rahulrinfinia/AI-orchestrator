#!/bin/zsh
# Scratch copies of the dev database. Never touches the main `flowmd` database.
#   scratch-db.sh create              -> prints the new name (flowmd_verify_tmp_<epoch>_<n>), also saved in /tmp/flowmd_scratch_db
#   scratch-db.sh list
#   scratch-db.sh drop <name>         -> drops that one scratch database
#   scratch-db.sh drop --all          -> drops every flowmd_verify_tmp_* database (stops anything still using them)
source "${0:A:h}/env.sh"
case "${1:-}" in
  create)
    NAME="${SCRATCH_PREFIX}$(date +%s)_${RANDOM}"
    pg psql -U "$PG_USER" -d postgres -c "CREATE DATABASE $NAME" >/dev/null || exit 1
    # A few "foreign key" errors for service_package_composition while restoring are normal and harmless.
    pg sh -c "pg_dump -U $PG_USER flowmd | psql -U $PG_USER -d $NAME -q" >/dev/null 2>&1
    echo "$NAME" > /tmp/flowmd_scratch_db
    echo "$NAME"
    ;;
  list)
    pg psql -U "$PG_USER" -d postgres -At -c "select datname from pg_database where datname like '${SCRATCH_PREFIX}%' order by 1"
    ;;
  drop)
    TARGET="${2:-}"
    if [[ "$TARGET" == "--all" ]]; then
      for db in $(pg psql -U "$PG_USER" -d postgres -At -c "select datname from pg_database where datname like '${SCRATCH_PREFIX}%'"); do
        pg psql -U "$PG_USER" -d postgres -c "DROP DATABASE $db WITH (FORCE)" >/dev/null && echo "dropped $db"
      done
    elif is_scratch_db "$TARGET"; then
      pg psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS $TARGET WITH (FORCE)" >/dev/null && echo "dropped $TARGET"
    else
      echo "usage: $0 drop <${SCRATCH_PREFIX}name> | --all   (refusing: '${TARGET}' is not a scratch database)"; exit 2
    fi
    echo "left: $(pg psql -U "$PG_USER" -d postgres -At -c "select count(*) from pg_database where datname like '${SCRATCH_PREFIX}%'")"
    ;;
  *) echo "usage: $0 create | list | drop <name> | drop --all"; exit 2 ;;
esac
