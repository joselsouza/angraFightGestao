#!/bin/sh
# Sobe o back-end Java para a paridade (porta 8092), SOMENTE contra o Postgres local.
#   JAR=/caminho/gestao-0.0.1-SNAPSHOT.jar sh scripts/paridade/subir-java.sh
# Depende do JAR do sistema antigo (pasta backend/ do repositório do AngraFight em Java, não deste).
# Gere o JAR numa CÓPIA do backend/ (para não sujar aquele repositório):
#   cp -R <repositório-antigo>/backend /tmp/java-src && (cd /tmp/java-src && ./mvnw -q package -DskipTests)
# As variáveis SUPABASE_DB_* também apontam para o banco local: se o application.yml cair
# no padrão, ele continua local (nunca em produção).
set -e
: "${JAR:?defina JAR com o caminho do .jar do back-end Java}"
export DB_URL='jdbc:postgresql://localhost:54329/angrafight_paridade'
export DB_USER=postgres DB_PASSWORD=local
export SUPABASE_DB_URL="$DB_URL" SUPABASE_DB_USER=postgres SUPABASE_DB_PASSWORD=local
export APP_JWT_SECRET='segredo-de-paridade-com-mais-de-32-caracteres'
export APP_ADMIN_PASSWORD='admin123' APP_ADMIN_EMAIL='admin@teste.com' APP_ADMIN_NOME='Admin Teste'
export ASAAS_API_KEY='chave-falsa' ASAAS_BASE_URL='http://127.0.0.1:8094/v3' ASAAS_WEBHOOK_TOKEN='token-webhook-teste'
export APP_CORS_ORIGINS='http://localhost:5173' PORT=8092
exec java -jar "$JAR"
