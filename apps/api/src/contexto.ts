import type { Logger } from 'pino'
import type { Db } from './db.js'
import type { Env } from './env.js'
import { ServicoDeTokens } from './lib/token.js'

/** Dependências compartilhadas pelos módulos (o "container" que o Spring montava sozinho). */
export interface Contexto {
  env: Env
  db: Db
  log: Logger
  tokens: ServicoDeTokens
}

export function criarContexto(env: Env, db: Db, log: Logger): Contexto {
  return { env, db, log, tokens: new ServicoDeTokens(env.APP_JWT_SECRET, env.APP_JWT_EXPIRATION_HOURS) }
}
