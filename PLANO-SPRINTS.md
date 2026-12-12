# AngraFight em TypeScript + Node.js: plano de sprints

O sistema atual (`backend/` em Java/Spring Boot e `frontend/` em React/JSX) **não é alterado**.
A versão nova fica toda dentro de `angrafight-ts/`. Quando estiver pronta, essa pasta vira um
repositório próprio.

## Ponto de partida

| Parte | Hoje | Tamanho |
|---|---|---|
| Back-end | Spring Boot 4 · Java 17 · JPA · Flyway · Spring Security (JWT HS256) | ~5.200 linhas, 15 controllers, 17 tabelas, 12 migrations |
| Front-end | React 19 · Vite · JavaScript (JSX) · face-api no navegador | ~6.000 linhas, ~30 telas |
| Integrações | Asaas (cobranças + webhook), Web Push (VAPID), miniaturas de foto (ImageIO), 3 tarefas agendadas | |
| Infra | Postgres (Neon) · Render (API) · Cloudflare Pages (site) · GitHub Actions | |

## Stack escolhida

| Camada | Escolha | Por quê |
|---|---|---|
| Monorepo | **npm workspaces** | Simples, sem ferramenta extra. Front e back compartilham tipos |
| Linguagem | **TypeScript** em modo `strict` | Em tudo: API, site e código compartilhado |
| Servidor HTTP | **Express 5** | O framework Node mais usado no mercado. Middlewares para CORS (`cors`), compressão (`compression`) e upload (`multer`). O Express 5 já repassa erros de rotas `async` para o tratador de erros
| Validação | **Zod** | Um mesmo schema valida a requisição no back e tipa o formulário no front (faz o papel dos `*Dtos.java`) |
| Banco / ORM | **Prisma** + Postgres | `prisma db pull` lê o banco **atual**, então não é preciso reescrever o schema à mão |
| Autenticação | `jsonwebtoken` + `bcryptjs` | Compatível com os tokens e senhas que já existem (ver "Compatibilidade") |
| Tarefas agendadas | `node-cron` com fuso `America/Sao_Paulo` | Substitui os `@Scheduled` |
| Web Push | `web-push` | Substitui as ~150 linhas de criptografia manual do `WebPush.java` |
| Imagens | `sharp` | Substitui o `Miniaturas.java` (ImageIO) |
| Testes | **Vitest** + `supertest` | Mesmo runner no back e no front |
| Lint/format | ESLint (typescript-eslint) + Prettier | |
| Front-end | React 19 + Vite + **TSX** + React Router 7 | Mesma base de hoje, convertida para TypeScript |

> Decisão: **Express 5** no lugar do Fastify do plano original. O resto da stack não muda.

## Estrutura de pastas

```
angrafight-ts/
├── package.json            ← workspaces + scripts gerais (dev, build, test, lint)
├── tsconfig.base.json
├── docker-compose.yml      ← Postgres local para desenvolvimento
├── apps/
│   ├── api/                ← back-end Node + Express
│   │   ├── prisma/schema.prisma
│   │   └── src/
│   │       ├── server.ts, app.ts, env.ts
│   │       ├── middlewares/ ← auth, validação, erros
│   │       ├── jobs/       ← tarefas agendadas
│   │       └── modules/    ← um por domínio, igual aos pacotes Java:
│   │           aluno/ turma/ plano/ presenca/ graduacao/ financeiro/
│   │           cobranca/ portal/ push/ usuario/ auth/ dashboard/ health/
│   │           (cada um com routes.ts (Router do Express), service.ts, schemas.ts, *.test.ts)
│   └── web/                ← front-end React + Vite em TSX
│       ├── academias/      ← mesma configuração por academia de hoje
│       └── src/
├── packages/
│   └── shared/             ← schemas Zod, enums (Faixa, StatusMensalidade…) e tipos da API
└── landing/                ← página estática (cópia)
```

## Compatibilidade com o sistema atual

A versão nova usa **o mesmo banco** e os **mesmos contratos de API**. Assim dá para trocar o Java pelo
Node sem migrar dados e sem quebrar o site.

- **Banco**: as tabelas continuam as mesmas. Na primeira subida, o Prisma Migrate faz *baseline* do
  schema atual e ignora a tabela `flyway_schema_history`.
- **JWT**: o Java assina com HS256 usando como chave o **SHA-256 de `APP_JWT_SECRET`**, com os claims
  `scope`, `uid`/`aid` e `nome` e validade de 12h. O Node precisa fazer igual para que tokens já emitidos continuem válidos.
- **Senhas**: os hashes BCrypt do Spring (`$2a$`) são lidos pelo `bcryptjs` sem conversão.
- **Rotas e JSON**: mesmos caminhos (`/api/...`), mesmos nomes de campo, mesmas datas no fuso
  `America/Sao_Paulo` e mesmo formato de erro do `ApiExceptionHandler`.
- **Variáveis de ambiente**: mesmos nomes (`DB_URL`, `APP_JWT_SECRET`, `ASAAS_API_KEY`…). A única
  diferença é o `DB_URL`, que deixa de ser JDBC (`jdbc:postgresql://`) e passa a ser `postgresql://`.

---

## Sprints

Cada sprint termina com algo que roda e com testes passando. Os tamanhos são estimativas para quem
está aprendendo a stack. A ordem segue as dependências: autenticação → cadastros → operação → dinheiro → extras.

### Sprint 0: Fundação (1 semana)
**Objetivo:** criar o monorepo e deixar o ambiente rodando de ponta a ponta.
- `angrafight-ts/` com npm workspaces, `tsconfig` strict, ESLint, Prettier e Vitest
- `docker-compose.yml` com Postgres 16 local
- `apps/api` com Express: `GET /api/health`, leitura do `.env` validada com Zod (`env.ts`), logger (pino)
- `packages/shared` criado e importado pela API
- Prisma: `db pull` num banco local migrado com os SQLs `V1`…`V12`, gerando `schema.prisma`
- Plugin de erros com o mesmo formato JSON do `ApiExceptionHandler` (`NegocioException` → 400 e `NaoEncontradoException` → 404)

**Pronto quando:** `npm run dev` sobe a API, `/api/health` responde e `npm test` passa.
**Aprende:** workspaces, tsconfig, ESM, Express (middlewares e roteadores), Prisma, Zod.

### Sprint 1: Autenticação, usuários e segurança (1 semana)
- `POST /api/auth/login`, `GET /api/auth/me` e JWT compatível com o Java
- Middlewares de autorização por *scope*: `ADMIN`, `INSTRUTOR` e `ALUNO`, reproduzindo as regras do `SecurityConfig`
- CORS (`APP_CORS_ORIGINS`) e compressão gzip
- `/api/usuarios` (CRUD, só ADMIN)
- `AdminSeeder`: cria o admin na primeira subida
- Testes: login, token inválido ou expirado, acesso negado por perfil, e token gerado pelo Java aceito pelo Node

### Sprint 2: Cadastros base, com planos, turmas e alunos (2 semanas)
- `/api/planos` (com `plano_faixas`)
- `/api/turmas` + horários, e `GET /api/aluno/turmas`
- `/api/alunos`: CRUD, responsável, documentos, `conferencia-graduacao`, mídia e foto
- Miniaturas com `sharp`, incluindo o backfill das que faltam (`MiniaturaBackfill`)
- Upload multipart de até 10MB
- Enums `Faixa`, `Sexo` e `TipoPlano` em `packages/shared`
- Testes portados: `MiniaturasTest`, `EscolhaPlanoFaixaTest`, `TurmaSegurancaTest`

### Sprint 3: Presença e reconhecimento facial (1 semana)
- `/api/presencas`: listar, salvar chamada, excluir
- `POST /api/presencas/reconhecimento`: `FaceMatcher` em TypeScript, com distância euclidiana e limite de 0.5
- Restrição `presenca_unica` tratada como erro de negócio
- Testes: `FaceMatcherTest`

### Sprint 4: Graduação (1 semana)
- `/api/graduacao`: regras por faixa, status geral e por aluno, exame, registrar graduação, histórico
- Regras de tempo mínimo e meses por grau (V9 e V12)
- Testes: `GraduacaoServiceTest`

### Sprint 5: Financeiro e Asaas (2 semanas)
- `/api/financeiro`: mensalidades (gerar, pagar, estornar, cancelar, link e links em lote), inadimplentes, resumo
- `/api/cobrancas`: avulsas, config, sincronizar
- Cliente Asaas com `fetch` e timeout, tratando os erros da API
- `POST /api/asaas/webhook` com validação do `asaas-access-token` em tempo constante
- Jobs: gerar mensalidades no dia 1 às 06:00 e sincronizar o Asaas às 07:00
- Respeitar `APP_FINANCEIRO_INICIO_COBRANCA` e o vencimento no dia 10
- Testes: `CobrancaServiceTest` e `FinanceiroAsaasTest`, com o Asaas simulado por `msw` ou `nock`

### Sprint 6: Portal do aluno e notificações push (1–2 semanas)
- `/api/aluno/*`: login por CPF, me, troca de senha, mensalidades, cobranças, evolução, presenças, graduações
- `/api/alunos/{id}/acesso` (ver e redefinir) e limite de tentativas de login (`TentativasLogin`)
- Push com a lib `web-push`: chave VAPID, inscrições de admin e de aluno, teste, avisos automáticos (`AvisosPush`)
- `GET /api/dashboard`, keep-alive e job diário
- Testes: `PortalAlunoServiceTest`, `PortalSegurancaTest`, `PushSegurancaTest`, `AvisosPushTest`

**Ao fim da Sprint 6, a API Node cobre 100% da API Java.**

### Sprint 7: Front-end em TypeScript (2 semanas)
- Copiar `frontend/` para `apps/web` e converter `.jsx`/`.js` em `.tsx`/`.ts`, em fatias:
  1. `lib/` (api, auth, format, host, push, face): base tipada
  2. `components/`
  3. Páginas por domínio, na mesma ordem das sprints 2–6
- `lib/api.ts` usando os tipos de `packages/shared`, para que o front saiba exatamente o que cada rota devolve
- Formulários validados com os mesmos schemas Zod da API
- Manter o sistema de `academias/` (`academia.plugin.js` → `.ts`)
- Testes: `host.test` portado e testes de componentes com Testing Library nos fluxos críticos (login, chamada)

### Sprint 8: Paridade, deploy e virada (1 semana)
- **Teste de paridade:** um script chama a mesma rota no Java e no Node, com o mesmo banco de teste, e compara os JSONs
- `Dockerfile` da API (multi-stage, Node 22 alpine), menor e com menos RAM que o Java
- GitHub Actions: lint, typecheck e testes em todo PR, deploy do site no Cloudflare Pages e da API no Render
- Mover `angrafight-ts/` para o novo repositório
- Virada: apontar o `apiUrl` para a API Node e manter o Java parado (não apagado) por algumas semanas como plano B

---

## Resumo

| Sprint | Entrega | Duração |
|---|---|---|
| 0 | Monorepo, Express, Prisma, health | 1 sem |
| 1 | Login, JWT, usuários | 1 sem |
| 2 | Planos, turmas, alunos, fotos | 2 sem |
| 3 | Presença e reconhecimento | 1 sem |
| 4 | Graduação | 1 sem |
| 5 | Financeiro e Asaas | 2 sem |
| 6 | Portal do aluno, push, dashboard | 1–2 sem |
| 7 | Front-end em TSX | 2 sem |
| 8 | Paridade, Docker, CI, virada | 1 sem |

**Total estimado:** 12 a 13 semanas.

## Regras durante a migração
1. Nada em `backend/`, `frontend/` ou `landing/` é modificado.
2. Toda rota portada ganha teste antes de a sprint ser dada como concluída.
3. O comportamento do Java é a referência. Se uma regra parecer errada, anote para corrigir **depois** da virada, não durante.
4. Nenhum segredo vai para o repositório. `.env.example` lista as variáveis sem valores.

---

## Andamento

Todas as sprints concluídas no branch `gagoraro/migracao-typescript`. Nenhuma troca em produção e
nenhum deploy foram feitos (veja o roteiro de virada no [README](README.md#virada-para-a-api-node-roteiro-não-executado)).

| Sprint | Commit | Resumo |
|---|---|---|
| 0 | `43f9bd3` | Monorepo (npm workspaces), Express 5, Prisma 7 com migration-base igual ao Flyway, health, Postgres local |
| 1 | `d5ba82a` | Login, JWT compatível com o Java (tokens trocáveis entre os dois), usuários, erros no formato do Spring |
| 2 | `6d8e8bf` | Planos, turmas, alunos, responsáveis, fotos e miniaturas |
| 3 | `d40a358` | Presença, chamada e reconhecimento facial |
| 4 | `e7cf83b` | Regras, status, exame e registro de graduação |
| 5 | `ce67fb1` | Mensalidades, cobranças avulsas, Asaas (com Asaas falso nos testes), webhook e jobs |
| 6 | `5bba57a` | Portal do aluno, Web Push com `node:crypto`, dashboard e keep-alive. API Node = 100% da API Java |
| 7 | `7c53bcd` | Front-end em TSX strict, tipos da API em `packages/shared`, testes com Vitest e Testing Library |
| 8 | — | Paridade 271/271 com scripts no repositório, Dockerfile da API, CI no GitHub Actions, README da virada |

Diferenças em relação ao plano original:
- **Formulários com Zod no site:** não adotado. O site continua com a validação do HTML e as mensagens
  da API, como hoje. Validar no navegador mudaria o comportamento das telas. Fica para depois da
  virada, conforme a regra 3.
- **Deploy no CI:** o workflow só verifica (lint, typecheck, testes, build e imagem Docker). O deploy fica
  para quando o repositório novo existir.
