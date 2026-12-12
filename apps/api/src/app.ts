import compression from 'compression'
import express, { type Express } from 'express'
import { pinoHttp } from 'pino-http'
import type { Contexto } from './contexto.js'
import { corsOrigins } from './env.js'
import { middlewareIdioma } from './lib/idioma.js'
import { replacerJson } from './lib/json.js'
import { corsDaApi } from './middlewares/cors.js'
import { metodoNaoPermitido, naoEncontrado, tratadorDeErros } from './middlewares/erros.js'
import { seguranca } from './middlewares/seguranca.js'
import { rotasAlunos } from './modules/aluno/routes.js'
import { rotasAuth } from './modules/auth/routes.js'
import { rotasCobrancas } from './modules/cobranca/routes.js'
import { rotasDashboard } from './modules/dashboard/routes.js'
import { rotasFinanceiro } from './modules/financeiro/routes.js'
import { rotasGraduacao } from './modules/graduacao/routes.js'
import { rotasPlanos } from './modules/plano/routes.js'
import { rotasPortal } from './modules/portal/routes.js'
import { rotasPush } from './modules/push/routes.js'
import { rotasPresencas } from './modules/presenca/routes.js'
import { rotasTurmas } from './modules/turma/routes.js'
import { rotasUsuarios } from './modules/usuario/routes.js'
import { rotasHealth } from './modules/health/routes.js'

export function criarApp(ctx: Contexto): Express {
  const app = express()
  app.disable('x-powered-by')
  app.set('json replacer', replacerJson)
  app.set('trust proxy', true)

  if (ctx.env.NODE_ENV !== 'test') app.use(pinoHttp({ logger: ctx.log }))
  app.use(
    compression({
      threshold: 1024,
      filter: (_req, res) => /json/.test(String(res.getHeader('Content-Type') ?? '')),
    }),
  )
  app.use('/api', ...corsDaApi(corsOrigins(ctx.env)))
  app.use(middlewareIdioma())
  app.use(seguranca(ctx.tokens))
  app.use(express.json({ limit: '15mb' }))

  app.use(rotasHealth(ctx))
  app.use(rotasAuth(ctx))
  app.use(rotasUsuarios(ctx))
  app.use(rotasPlanos(ctx))
  app.use(rotasTurmas(ctx))
  app.use(rotasAlunos(ctx))
  app.use(rotasPresencas(ctx))
  app.use(rotasGraduacao(ctx))
  app.use(rotasFinanceiro(ctx))
  app.use(rotasCobrancas(ctx))
  app.use(rotasPortal(ctx))
  app.use(rotasPush(ctx))
  app.use(rotasDashboard(ctx))

  app.use(metodoNaoPermitido(app as unknown as { router: { stack: unknown[] } }))
  app.use(naoEncontrado)
  app.use(tratadorDeErros(ctx.log))
  return app
}
