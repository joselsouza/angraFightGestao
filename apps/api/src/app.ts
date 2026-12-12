import compression from 'compression'
import express, { type Express } from 'express'
import { pinoHttp } from 'pino-http'
import type { Contexto } from './contexto.js'
import { corsOrigins } from './env.js'
import { replacerJson } from './lib/json.js'
import { corsDaApi } from './middlewares/cors.js'
import { naoEncontrado, tratadorDeErros } from './middlewares/erros.js'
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
  app.use(express.json({ limit: '15mb' }))

  app.use(rotasHealth())

  app.use(naoEncontrado)
  app.use(tratadorDeErros(ctx.log))
  return app
}
