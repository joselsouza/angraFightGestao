#!/bin/sh
# Sobe a API Node para a paridade (porta 8093), SOMENTE contra o Postgres local.
set -e
cd "$(dirname "$0")/../../apps/api"
export DB_URL=postgresql://postgres@localhost:54329/angrafight_paridade_node
export APP_JWT_SECRET='segredo-de-paridade-com-mais-de-32-caracteres' PORT=8093 APP_JOBS=false
export ASAAS_API_KEY=chave-falsa ASAAS_BASE_URL='http://127.0.0.1:8095/v3' ASAAS_WEBHOOK_TOKEN=token-webhook-teste
export NODE_ENV=development
exec npx tsx --conditions=source src/server.ts
