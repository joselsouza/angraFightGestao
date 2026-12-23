import type { Request, RequestHandler, Response } from 'express'
import jwt from 'jsonwebtoken'
import type { Claims, ServicoDeTokens } from '../lib/token.js'

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: Claims
    }
  }
}

export function escopos(c: Claims | undefined): Set<string> {
  return new Set((c?.scope ?? '').split(' ').filter(Boolean))
}

type Regra = { metodo?: string; padrao: RegExp; acesso: 'publico' | string[] }

function caminho(p: string): RegExp {
  if (p.endsWith('/**')) {
    const base = p.slice(0, -3).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`^${base}(/.*)?$`)
  }
  return new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
}

const REGRAS: Regra[] = [
  { metodo: 'OPTIONS', padrao: /^\/.*/, acesso: 'publico' },
  { padrao: caminho('/api/auth/login'), acesso: 'publico' },
  { padrao: caminho('/api/aluno/auth/login'), acesso: 'publico' },
  { padrao: caminho('/api/health'), acesso: 'publico' },
  { padrao: caminho('/error'), acesso: 'publico' },
  { metodo: 'GET', padrao: caminho('/api/push/chave'), acesso: 'publico' },
  { metodo: 'POST', padrao: caminho('/api/asaas/webhook'), acesso: 'publico' },
  { padrao: caminho('/api/aluno/**'), acesso: ['ALUNO'] },
  { padrao: caminho('/api/usuarios/**'), acesso: ['ADMIN'] },
  { metodo: 'DELETE', padrao: /^\/api\/alunos\/[^/]+\/definitivo$/, acesso: ['ADMIN'] },
  { padrao: /^.*$/, acesso: ['ADMIN', 'INSTRUTOR'] },
]

function metadados(req: Request): string {
  return `resource_metadata="${req.protocol}://${req.get('host')}/.well-known/oauth-protected-resource"`
}

function naoAutenticado(req: Request, res: Response, erro?: string): void {
  res.setHeader(
    'WWW-Authenticate',
    erro
      ? `Bearer error="invalid_token", error_description="An error occurred while attempting to decode the Jwt: ${erro}", error_uri="https://tools.ietf.org/html/rfc6750#section-3.1", ${metadados(req)}`
      : `Bearer ${metadados(req)}`,
  )
  res.status(401).end()
}

function motivoDoErro(valor: string, e: unknown): string {
  const decodificado = jwt.decode(valor, { complete: true })
  if (!decodificado || typeof decodificado.payload === 'string') return 'Malformed token'
  if (e instanceof jwt.TokenExpiredError) {
    return `Jwt expired at ${e.expiredAt.toISOString().replace('.000Z', 'Z')}`
  }
  return 'Signed JWT rejected: Invalid signature'
}

function semPermissao(res: Response): void {
  res.setHeader(
    'WWW-Authenticate',
    'Bearer error="insufficient_scope", error_description="The request requires higher privileges than provided by the access token.", error_uri="https://tools.ietf.org/html/rfc6750#section-3.1"',
  )
  res.status(403).end()
}

export function seguranca(tokens: ServicoDeTokens): RequestHandler {
  return (req, res, next) => {
    const cab = req.headers.authorization
    if (cab && /^bearer /i.test(cab)) {
      const valor = cab.slice(7).trim()
      try {
        req.auth = tokens.verificar(valor)
      } catch (e) {
        return naoAutenticado(req, res, motivoDoErro(valor, e))
      }
    }
    const regra = REGRAS.find((r) => (!r.metodo || r.metodo === req.method) && r.padrao.test(req.path))!
    if (regra.acesso === 'publico') return next()
    if (!req.auth) return naoAutenticado(req, res)
    const meus = escopos(req.auth)
    if (!regra.acesso.some((s) => meus.has(s))) return semPermissao(res)
    next()
  }
}
