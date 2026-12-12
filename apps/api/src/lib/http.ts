import type { Request } from 'express'
import { ErroPadrao, HttpErro } from './erros.js'

/** @PathVariable Long: texto não numérico → 400. */
export function idDoCaminho(req: Request, nome = 'id'): bigint {
  const v = req.params[nome]
  if (typeof v !== 'string' || !/^-?\d+$/.test(v)) {
    throw new ErroPadrao(400)
  }
  return BigInt(v)
}

/** @RequestParam opcional. */
export function parametro(req: Request, nome: string): string | undefined {
  const v = req.query[nome]
  if (Array.isArray(v)) return typeof v[0] === 'string' ? v[0] : undefined
  return typeof v === 'string' ? v : undefined
}

/** Claims do usuário autenticado (a rota já passou pela segurança). */
export function quem(req: Request) {
  if (!req.auth) throw new HttpErro(401)
  return req.auth
}
