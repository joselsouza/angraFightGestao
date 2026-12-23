import type { Request } from 'express'
import { ehDataValida } from './data.js'
import { ErroPadrao, HttpErro, NegocioException } from './erros.js'

export function idDoCaminho(req: Request, nome = 'id'): bigint {
  const v = req.params[nome]
  if (typeof v !== 'string' || !/^-?\d+$/.test(v)) {
    throw new ErroPadrao(400)
  }
  return BigInt(v)
}

export function parametro(req: Request, nome: string): string | undefined {
  const v = req.query[nome]
  if (Array.isArray(v)) return typeof v[0] === 'string' ? v[0] : undefined
  return typeof v === 'string' ? v : undefined
}

export function quem(req: Request) {
  if (!req.auth) throw new HttpErro(401)
  return req.auth
}

export function parametroData(req: Request, nome: string): string | undefined {
  const v = parametro(req, nome)
  if (v === undefined || v === '') return undefined
  if (!ehDataValida(v)) throw new HttpErro(400, `Data inválida: ${v}`)
  return v
}

export function parametroId(req: Request, nome: string): bigint | undefined {
  const v = parametro(req, nome)
  if (v === undefined || v === '') return undefined
  if (!/^-?\d+$/.test(v)) throw new ErroPadrao(400)
  return BigInt(v)
}

export function parametroBooleano(req: Request, nome: string): boolean | undefined {
  const v = parametro(req, nome)?.trim()
  if (v === undefined || v === '') return undefined
  const s = v.toLowerCase()
  if (['true', 'on', 'yes', '1'].includes(s)) return true
  if (['false', 'off', 'no', '0'].includes(s)) return false
  throw new ErroPadrao(400)
}

export function parametroEnum<const T extends readonly string[]>(req: Request, nome: string, valores: T): T[number] | undefined {
  const v = parametro(req, nome)?.trim()
  if (v === undefined || v === '') return undefined
  if (!valores.includes(v)) throw new ErroPadrao(400)
  return v
}

export function parametroAnoMesObrigatorio(req: Request, nome: string): string {
  const v = parametro(req, nome) ?? ''
  const m = /^(\d{4})-(\d{2})$/.exec(v.trim())
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new NegocioException('Mês inválido. Use o formato AAAA-MM.')
  return v.trim()
}

export function parametroAnoMes(req: Request, nome: string, padrao: () => string): string {
  const v = parametro(req, nome)
  if (v === undefined || v.trim() === '') return padrao()
  const m = /^(\d{4})-(\d{2})$/.exec(v)
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new HttpErro(400, `Data inválida: ${v}`)
  return v
}
