#!/bin/sh
# Alternativa ao docker-compose: sobe um Postgres local (Homebrew/apt) só para este projeto,
# com dados em .local/pgdata e na porta 54329. Cria angrafight_dev e angrafight_test.
set -e
cd "$(dirname "$0")/.."
PGDATA=.local/pgdata
PORT=54329
export LC_ALL=${LC_ALL:-en_US.UTF-8}
mkdir -p .local
if [ ! -f "$PGDATA/PG_VERSION" ]; then
  initdb -D "$PGDATA" -U postgres --auth=trust -E UTF8 >/dev/null
fi
if ! pg_ctl -D "$PGDATA" status >/dev/null 2>&1; then
  pg_ctl -D "$PGDATA" -o "-p $PORT -k /tmp" -l .local/pg.log -w start
fi
for db in angrafight_dev angrafight_test; do
  psql -h localhost -p $PORT -U postgres -tAc "select 1 from pg_database where datname='$db'" | grep -q 1 \
    || psql -h localhost -p $PORT -U postgres -qc "create database $db"
done
echo "Postgres local em postgresql://postgres@localhost:$PORT (bancos angrafight_dev e angrafight_test)"
