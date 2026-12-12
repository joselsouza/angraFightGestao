import type { Logger } from 'pino'
import type { Db } from './db.js'
import { corsOrigins, type Env } from './env.js'
import { ServicoDeTokens } from './lib/token.js'
import { AsaasClient } from './modules/cobranca/asaas.js'
import { TentativasLogin } from './modules/portal/tentativas.js'
import { AvisosPush } from './modules/push/avisos.js'
import { PushService } from './modules/push/service.js'

/** Dependências compartilhadas pelos módulos (o "container" que o Spring montava sozinho). */
export interface Contexto {
  env: Env
  db: Db
  log: Logger
  tokens: ServicoDeTokens
  asaas: AsaasClient
  avisos: AvisosPush
  push: PushService
  tentativas: TentativasLogin
}

export function criarContexto(env: Env, db: Db, log: Logger): Contexto {
  const push = new PushService(db, corsOrigins(env), log)
  const avisos = new AvisosPush(db, log)
  avisos.entregador = push
  return {
    env,
    db,
    log,
    tokens: new ServicoDeTokens(env.APP_JWT_SECRET, env.APP_JWT_EXPIRATION_HOURS),
    asaas: new AsaasClient(env.ASAAS_API_KEY, env.ASAAS_BASE_URL, log),
    avisos,
    push,
    tentativas: new TentativasLogin(),
  }
}
