import { Router } from 'express'
import type { Contexto } from '../../contexto.js'
import type { Db } from '../../db.js'
import { offsetDateTime } from '../../lib/tempo.js'

/** Registra um ping no banco (mantém o banco acordado; vem da época do Supabase). */
export async function pingKeepAlive(db: Db, origem: string): Promise<Date> {
  const [r] = await db.$queryRaw<{ quando: Date }[]>`SELECT keep_alive_ping(${origem}) AS quando`
  return r!.quando
}

export function rotasHealth(ctx: Contexto): Router {
  const r = Router()
  r.get('/api/health', (_req, res) => {
    res.json({ status: 'UP' })
  })
  r.post('/api/keep-alive/ping', async (_req, res) => {
    res.json({ pingedAt: offsetDateTime(await pingKeepAlive(ctx.db, 'manual')) })
  })
  return r
}
