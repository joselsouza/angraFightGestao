#!/bin/sh
# API Node para os testes E2E: recria o banco LOCAL angrafight_e2e e sobe na porta 8181.
# Nunca aponta para produção: o host do banco é fixo em localhost.
set -e
cd "$(dirname "$0")/.."
PG="psql -h localhost -p 54329 -U postgres"
$PG -qc "drop database if exists angrafight_e2e" 2>/dev/null
$PG -qc "create database angrafight_e2e"
$PG -q -d angrafight_e2e -f apps/api/prisma/migrations/0_init/migration.sql >/dev/null
cd apps/api
export DB_URL=postgresql://postgres@localhost:54329/angrafight_e2e DB_USER= DB_PASSWORD=
export PORT=8181 NODE_ENV=development APP_JOBS=false
export APP_JWT_SECRET='segredo-de-e2e-com-mais-de-32-caracteres!!'
export APP_CORS_ORIGINS=http://localhost:4173
export APP_ADMIN_NOME='Admin E2E' APP_ADMIN_EMAIL=admin@e2e.local APP_ADMIN_PASSWORD=admin123
export APP_ALUNO_SENHA_PADRAO=123456
export ASAAS_API_KEY= ASAAS_WEBHOOK_TOKEN=
exec npx tsx --conditions=source src/server.ts
