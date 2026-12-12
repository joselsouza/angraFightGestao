import type { Logger } from 'pino'
import type { Db } from './db.js'
import type { Env } from './env.js'

/** Dependências compartilhadas pelos módulos (o "container" que o Spring montava sozinho). */
export interface Contexto {
  env: Env
  db: Db
  log: Logger
}
