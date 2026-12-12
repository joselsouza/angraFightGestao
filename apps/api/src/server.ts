import 'dotenv/config'
import { pino } from 'pino'
import { criarApp } from './app.js'
import { criarContexto } from './contexto.js'
import { criarDb } from './db.js'
import { lerEnv, urlDoBanco } from './env.js'
import { iniciarJobs } from './jobs.js'
import { definirFuso } from './lib/tempo.js'
import { gerarMiniaturasFaltantes } from './modules/aluno/miniaturas.js'
import { semearAdmin } from './modules/usuario/routes.js'

const env = lerEnv()
process.env.TZ = env.APP_TIMEZONE
definirFuso(env.APP_TIMEZONE)

const log = pino({ level: env.NODE_ENV === 'production' ? 'info' : 'debug' })
const db = criarDb(urlDoBanco(env))
const ctx = criarContexto(env, db, log)
await semearAdmin(ctx)
void gerarMiniaturasFaltantes(ctx)

const app = criarApp(ctx)
const servidor = app.listen(env.PORT, () => {
  log.info(`API AngraFight ouvindo na porta ${env.PORT}`)
  // ApplicationReadyEvent: os jobs (e a geração do mês) começam com o servidor de pé.
  const jobs = env.APP_JOBS ? iniciarJobs(ctx) : []
  process.once('beforeExit', () => jobs.forEach((j) => j.stop()))
})

async function encerrar(sinal: string): Promise<void> {
  log.info(`${sinal} recebido, encerrando`)
  servidor.close()
  await db.$disconnect()
  process.exit(0)
}
process.on('SIGTERM', () => void encerrar('SIGTERM'))
process.on('SIGINT', () => void encerrar('SIGINT'))
