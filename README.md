# AngraFight · TypeScript + Node.js

Reescrita do sistema de gestão AngraFight em **TypeScript + Node.js**. O sistema atual tem back-end em
Java/Spring Boot e front-end em React/JSX.
A API Node responde com o mesmo formato que a API Java, e o teste de paridade confirma isso. O site é o
mesmo front-end, agora em TSX. O plano, sprint a sprint, está em [PLANO-SPRINTS.md](PLANO-SPRINTS.md).

## Estrutura

```
apps/api         API: Node 22 + Express 5 + Prisma 7 (Postgres) + Zod
apps/web         site: React 19 + Vite + TSX (área da equipe e portal do aluno)
packages/shared  enums e tipos das respostas da API, usados pelos dois lados
scripts/         Postgres local e teste de paridade Java × Node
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

# 5. Site em modo dev (http://localhost:5173), falando com a API local
npm run dev:web
```

O site lê a academia em `apps/web/academias/<id>/` (`ACADEMIA=angrafight` por padrão) e a URL da API
em `VITE_API_URL` (veja `apps/web/.env.example`). Sem essa variável, em desenvolvimento ele usa
`http://localhost:8080`.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` / `npm run dev:web` | API (tsx watch) / site (Vite) com recarga automática |
| `npm run typecheck` | `tsc --noEmit` em todos os pacotes e nos scripts |
| `npm test` | testes (Vitest). A API usa o banco **local** `angrafight_test`, recriado a cada execução; o site usa jsdom e uma API simulada |
| `npm run lint` | ESLint (TypeScript + regras de hooks do React) |
| `npm run build` | compila shared e API para `dist/` e gera o site em `apps/web/dist` |
| `npm run paridade` | teste de paridade Java × Node (veja abaixo) |

## Variáveis de ambiente da API

Os nomes são os mesmos do back-end Java (lista completa em [.env.example](.env.example)). A única
diferença é `DB_URL`, que usa `postgresql://...` em vez de `jdbc:postgresql://...`. O prefixo `jdbc:`
também é aceito e removido. `DB_USER` e `DB_PASSWORD` continuam separados, como no Java.

## Teste de paridade (Java × Node)

O script [`scripts/paridade/executar.ts`](scripts/paridade/executar.ts) roda os mesmos cenários nos
dois back-ends. Cada back-end usa o seu banco **local**, zerado e semeado do mesmo jeito antes de cada
cenário. No fim, o script compara:

- **status HTTP, cabeçalhos relevantes e corpo JSON** de cada requisição;
- **o estado final do banco**: todas as tabelas, linha a linha;
- **as chamadas ao Asaas**: o Asaas nunca é chamado de verdade. O script sobe dois Asaas falsos locais,
  um por back-end, e compara as requisições que cada um recebeu.

Alguns valores são legitimamente diferentes entre os dois back-ends e viram marcadores antes da
comparação: tokens JWT, datas-hora "de agora", chaves VAPID geradas e miniaturas JPEG.

Em consultas sem `ORDER BY`, ou com empate no `ORDER BY`, o Java não garante a ordem das linhas. Por
isso, essas listas são comparadas como conjunto. Na API Node, essas consultas desempatam pelo `id`.

Resultado atual: **271/271 verificações idênticas em 8 cenários**, cobrindo todas as rotas da API.

Também foi conferido o que a virada precisa entre os dois back-ends: um token emitido pelo Java vale na
API Node, e a API Node usa as chaves de push (VAPID) que o Java gravou no banco. A chave pública é a
mesma e a assinatura é válida.

> **Dependência do sistema antigo:** `scripts/paridade/subir-java.sh` precisa do JAR do back-end Java,
> que fica no repositório do sistema atual (pasta `backend/`), não neste. Sem esse JAR, a paridade não roda.
> O resto do projeto não depende dele.

```sh
sh scripts/paridade/preparar-bancos.sh                 # cria angrafight_paridade e angrafight_paridade_node
JAR=/tmp/java-src/target/gestao-0.0.1-SNAPSHOT.jar \
  sh scripts/paridade/subir-java.sh                    # Java na porta 8092 (instruções no script)
sh scripts/paridade/subir-node.sh                      # Node na porta 8093 (outro terminal)
npm run paridade                                       # todos os cenários
npm run paridade -- "Sprint 5"                         # só os cenários cujo nome contém o filtro
```

O script se recusa a rodar se algum dos bancos não for local.

## Docker (API)

O [`Dockerfile`](Dockerfile) da raiz gera a imagem da API em duas etapas, sobre Node 22 alpine:

1. **build**: compila `packages/shared` e `apps/api` e gera o cliente do Prisma;
2. **runtime**: leva só as dependências de produção e o JavaScript compilado, roda como usuário `node`
   e tem `HEALTHCHECK` em `/api/health`.

```sh
docker build -t angrafight-api .
docker run --env-file apps/api/.env -p 8080:8080 angrafight-api
```

O site é estático (`apps/web/dist`) e não entra na imagem.

## CI

O arquivo [`.github/workflows/ci.yml`](.github/workflows/ci.yml) passa a valer quando esta pasta for a
raiz do repositório. Em cada push na `main` e em cada pull request, ele:

1. instala as dependências e roda lint, typecheck, testes (com um Postgres descartável) e build;
2. constrói a imagem Docker, sobe a imagem com um Postgres e confere o `/api/health`.

O CI não publica nem faz deploy.

## Virada para a API Node (roteiro, não executado)

A troca em produção **não foi feita**. Este é o roteiro sugerido. O Java continua pronto para voltar a
qualquer momento.

1. **Repositório novo.** Publique esta pasta como raiz de um repositório e confira se o CI passa.
2. **Banco.** A API Node usa o **mesmo** Postgres de produção (Neon) e o mesmo schema criado pelo
   Flyway, sem migração de dados. Marque a migration-base como já aplicada. Esse passo roda uma vez só,
   numa máquina com acesso ao banco, e só cria a tabela `_prisma_migrations`:
   ```sh
   DB_URL=postgresql://... DB_USER=... DB_PASSWORD=... \
     npm run prisma -w @angrafight/api -- migrate resolve --applied 0_init
   ```
3. **API no Render.** Crie um serviço novo a partir do `Dockerfile`, com as mesmas variáveis do serviço
   Java. Só mude `DB_URL` para `postgresql://...` e use o **mesmo** `APP_JWT_SECRET`. Assim, os tokens
   já emitidos continuam válidos e ninguém precisa entrar de novo. As chaves de push (VAPID) ficam no
   banco (`push_chaves`), então as inscrições de notificação também continuam valendo.
4. **Asaas.** Aponte o webhook do Asaas para a URL da API nova, com o mesmo `ASAAS_WEBHOOK_TOKEN`.
5. **Jobs.** Deixe `APP_JOBS=true` **só** na API Node. Com o Java parado, os jobs não rodam em
   duplicidade: mensalidades do mês, sincronização do Asaas e keep-alive. O workflow
   `supabase-keep-alive` do sistema atual é resto da época do Supabase e não toca no Neon. Ele pode ser
   desativado no repositório atual, mas isso fica a seu critério.
6. **Site.** Troque `apiUrl` em `apps/web/academias/angrafight/academia.json` (ou `VITE_API_URL`) para a
   URL da API Node e publique o site (`npm run deploy -w @angrafight/web`, Cloudflare Pages).
7. **Plano B.** Mantenha o serviço Java **parado, não apagado**, por algumas semanas. Para voltar, basta
   reapontar o `apiUrl` e o webhook do Asaas. Enquanto o Java for plano B, **não altere o schema do
   banco**. Uma migration nova do Prisma pode deixar o Flyway do Java incompatível.

## Observações

- **Accept-Language.** As mensagens de validação seguem o `Accept-Language`, como no Java: português por
  padrão e inglês quando o navegador pede outro idioma.
- **npm audit.** Aponta alertas no pacote `effect`, que só a **CLI** do Prisma usa (ferramenta de
  desenvolvimento). Ele não entra no código da API nem na imagem Docker, e não tem correção sem voltar
  para o Prisma 6.
- **Bug encontrado pelo TypeScript.** No front-end atual, `MinhasGraduacoes`
  (`pages/portal/MinhaEvolucao.jsx`) usa `<Faixa>` sem importar o componente. A página
  `/evolucao/graduacoes` do portal do aluno quebra quando o aluno tem alguma graduação. O erro foi
  corrigido aqui, e o front-end atual continua sem alteração.

## Testes no navegador (E2E)

`npm run e2e` baixa retratos de domínio público (Wikimedia) para `.local/e2e-fotos`, recria o banco **local**
`angrafight_e2e` (Postgres em localhost:54329), sobe a API Node na porta 8181 e o site (build de produção) na 4173.
Depois percorre no Chromium: login, turma, cadastro de aluno com foto (vetor facial gerado no `face.worker`),
chamada, reconhecimento facial da foto da turma (2 reconhecidos e 1 desconhecido), graduação, mensalidades
(gerar e receber) e portal do aluno (primeiro acesso, financeiro, presenças e graduações).

O trace do Playwright fica desligado de propósito: a gravação de snapshots trava a análise facial no worker.
