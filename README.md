# AngraFight · TypeScript + Node.js

Reescrita do sistema de gestão AngraFight (back-end Java/Spring Boot e front-end React/JSX)
em **TypeScript + Node.js**. O plano completo, sprint a sprint, está em [PLANO-SPRINTS.md](PLANO-SPRINTS.md).

## Estrutura

```
apps/api         API em Node + Express 5 + Prisma 7 (Postgres)
apps/web         site em React 19 + Vite + TSX
packages/shared  enums e tipos compartilhados entre a API e o site
```

## Rodando localmente

Requisitos: Node 22+ e um Postgres local. **Nunca** use o banco de produção no desenvolvimento.

```sh
# 1. Postgres local (porta 54329, bancos angrafight_dev e angrafight_test)
docker compose up -d          # com Docker
npm run db:local              # sem Docker (Postgres do Homebrew/apt)

# 2. Dependências e configuração
npm install
cp .env.example apps/api/.env   # ajuste APP_JWT_SECRET

# 3. Schema no banco de desenvolvimento
npm run db:migrate -w @angrafight/api

# 4. API em modo dev (http://localhost:8080)
npm run dev
```

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | API com recarga automática (tsx watch) |
| `npm run typecheck` | `tsc --noEmit` em todos os pacotes |
| `npm test` | testes (Vitest). A API usa o banco **local** `angrafight_test`, recriado a cada execução |
| `npm run lint` | ESLint |
| `npm run build` | compila tudo para `dist/` |

## Observações

- `npm audit` aponta 3 alertas no pacote `effect`, usado só pela **CLI** do Prisma (ferramenta de
  desenvolvimento). Eles não entram no código da API e não têm correção sem voltar para o Prisma 6.
