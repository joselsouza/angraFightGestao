import type { Request, RequestHandler, Response } from 'express'
import type { Claims, ServicoDeTokens } from '../lib/token.js'

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Claims do JWT de quem fez a requisição (se autenticado). */
      auth?: Claims
    }
  }
}

/** Escopos do JWT ("scope" separado por espaço, como o Spring lê). */
export function escopos(c: Claims | undefined): Set<string> {
  return new Set((c?.scope ?? '').split(' ').filter(Boolean))
}

type Regra = { metodo?: string; padrao: RegExp; acesso: 'publico' | string[] }

/** Padrão estilo Spring: "/api/aluno/**" casa "/api/aluno" e qualquer coisa abaixo. */
function caminho(p: string): RegExp {
  if (p.endsWith('/**')) {
    const base = p.slice(0, -3).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return new RegExp(`^${base}(/.*)?$`)
  }
  return new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
}

/** As mesmas regras, na mesma ordem, do SecurityConfig.filterChain do Java. */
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

function semPermissao(req: Request, res: Response): void {
  res.setHeader(
    'WWW-Authenticate',
    `Bearer error="insufficient_scope", error_description="The request requires higher privileges than provided by the access token.", error_uri="https://tools.ietf.org/html/rfc6750#section-3.1", ${metadados(req)}`,
  )
  res.status(403).end()
}

/**
 * Autenticação (Bearer JWT) + autorização por caminho. Como no Spring Resource Server:
 *  - token presente e inválido → 401 em qualquer rota;
 *  - rota protegida sem token → 401; com token sem o escopo exigido → 403 (corpo vazio).
 */
export function seguranca(tokens: ServicoDeTokens): RequestHandler {
  return (req, res, next) => {
    const cab = req.headers.authorization
    if (cab && /^bearer /i.test(cab)) {
      const valor = cab.slice(7).trim()
      try {
        req.auth = tokens.verificar(valor)
      } catch (e) {
        const msg =
          e instanceof Error && e.name === 'TokenExpiredError'
            ? 'Jwt expired'
            : e instanceof Error && /malformed|jwt must/i.test(e.message)
              ? 'Malformed token'
              : 'Signed JWT rejected: Invalid signature'
        return naoAutenticado(req, res, msg)
      }
    }
    const regra = REGRAS.find((r) => (!r.metodo || r.metodo === req.method) && r.padrao.test(req.path))!
    if (regra.acesso === 'publico') return next()
    if (!req.auth) return naoAutenticado(req, res)
    const meus = escopos(req.auth)
    if (!regra.acesso.some((s) => meus.has(s))) return semPermissao(req, res)
    next()
  }
}
