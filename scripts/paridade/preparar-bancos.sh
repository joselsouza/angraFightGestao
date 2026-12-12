#!/bin/sh
# Cria os dois bancos LOCAIS da paridade (porta 54329):
#   angrafight_paridade       usado pelo Java (o Flyway cria o schema na primeira subida)
#   angrafight_paridade_node  usado pela API Node (schema da migration-base 0_init)
set -e
cd "$(dirname "$0")/../.."
P="psql -h localhost -p 54329 -U postgres"
for db in angrafight_paridade angrafight_paridade_node; do
  $P -tAc "select 1 from pg_database where datname='$db'" | grep -q 1 || $P -qc "create database $db"
done
if ! $P -d angrafight_paridade_node -tAc "select to_regclass('public.usuarios')" | grep -q usuarios; then
  $P -q -d angrafight_paridade_node -f apps/api/prisma/migrations/0_init/migration.sql
fi
echo "Bancos da paridade prontos."
