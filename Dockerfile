# syntax=docker/dockerfile:1
# Imagem da API (apps/api). Construa a partir da raiz do monorepo:
#   docker build -t angrafight-api .
#   docker run --env-file apps/api/.env -p 8080:8080 angrafight-api
# O site (apps/web) é estático e não entra nesta imagem.

ARG NODE_VERSION=22

# --- build: instala tudo, gera o cliente do Prisma e compila shared + api ----------------
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
# Só os package.json primeiro, para o cache do npm ci sobreviver a mudanças de código.
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @angrafight/shared --workspace @angrafight/api --include-workspace-root

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @angrafight/shared && npm run build -w @angrafight/api

# --- runtime: só dependências de produção e o JavaScript compilado -----------------------
FROM node:${NODE_VERSION}-alpine AS runtime
ENV NODE_ENV=production \
    PORT=8080
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
# A CLI do Prisma (com o Prisma Studio, que traz React) e o TypeScript entram como "peer opcional"
# do @prisma/client mesmo com --omit=dev. Nenhum deles é usado em execução: o cliente gerado
# (dist/generated) só precisa de @prisma/client e do adaptador pg.
RUN npm ci --omit=dev --workspace @angrafight/shared --workspace @angrafight/api --include-workspace-root \
    && rm -rf node_modules/prisma node_modules/@prisma/studio-core node_modules/@prisma/dev \
              node_modules/typescript node_modules/react node_modules/react-dom \
    && npm cache clean --force

COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist

USER node
WORKDIR /app/apps/api
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1
CMD ["node", "dist/server.js"]
