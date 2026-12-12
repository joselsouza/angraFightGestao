import { STATUS_CODES } from 'node:http'
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express'
import type { Logger } from 'pino'
import { Prisma } from '../generated/prisma/client.js'
import { ErroPadrao, HttpErro, NaoEncontradoException, NegocioException, ValidacaoException } from '../lib/erros.js'
import { offsetDateTime } from '../lib/tempo.js'
import { FORMATO_INVALIDO } from '../lib/validacao.js'

/** Resposta de erro no formato ProblemDetail (RFC 9457) que o Spring devolve. */
export function enviarProblema(req: Request, res: Response, status: number, detail?: string | null): void {
  const corpo: Record<string, unknown> = {}
  if (detail !== undefined && detail !== null) corpo.detail = detail
  corpo.instance = req.originalUrl.split('?')[0]
  corpo.status = status
  corpo.title = STATUS_CODES[status] ?? 'Error'
  res.status(status).type('application/problem+json').send(JSON.stringify(corpo))
}

/**
 * Erro "padrão" do Spring Boot (BasicErrorController), usado quando a requisição nem chega a um
 * controller: rota inexistente, parâmetro de caminho inválido, método não suportado.
 */
export function enviarErroPadrao(req: Request, res: Response, status: number): void {
  res.status(status).json({
    timestamp: offsetDateTime(new Date()),
    status,
    error: STATUS_CODES[status] ?? 'Error',
    path: req.originalUrl.split('?')[0],
  })
}

/**
 * Erros que o Spring traduz para DataIntegrityViolationException (→ 409): SQLSTATE das classes
 * 22 (dado inválido, ex.: número fora do limite) e 23 (violação de restrição).
 */
function ehViolacaoDeIntegridade(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2000', 'P2002', 'P2003', 'P2004', 'P2011', 'P2014', 'P2020'].includes(e.code)) return true
  }
  let atual: unknown = e
  for (let i = 0; i < 5 && atual && typeof atual === 'object'; i++) {
    const o = atual as Record<string, unknown>
    const codigo = o.code ?? o.originalCode
    if (typeof codigo === 'string' && /^2[23]\d{3}$/.test(codigo)) return true
    const kind = (o.cause as Record<string, unknown> | undefined)?.kind
    if (typeof kind === 'string' && /Constraint|UniqueConstraint|ForeignKey|NullConstraint/.test(kind)) return true
    atual = o.cause ?? o.meta
  }
  return false
}

export function tratadorDeErros(log: Logger): ErrorRequestHandler {
  return (err: unknown, req, res, _next) => {
    if (res.headersSent) return
    if (err instanceof NegocioException || err instanceof ValidacaoException) {
      return enviarProblema(req, res, 400, err.message)
    }
    if (err instanceof NaoEncontradoException) return enviarProblema(req, res, 404, err.message)
    if (err instanceof ErroPadrao) return enviarErroPadrao(req, res, err.status)
    if (err instanceof HttpErro) return enviarProblema(req, res, err.status, err.message || null)
    const tipo = (err as { type?: string } | null)?.type
    if (tipo === 'entity.parse.failed' || tipo === 'encoding.unsupported' || tipo === 'charset.unsupported') {
      return enviarProblema(req, res, 400, FORMATO_INVALIDO)
    }
    if (tipo === 'entity.too.large') return enviarProblema(req, res, 413, 'Arquivo ou dados grandes demais.')
    if (err instanceof RangeError && /^Data inválida/.test(err.message)) {
      return enviarProblema(req, res, 400, err.message)
    }
    if (ehViolacaoDeIntegridade(err)) {
      log.warn({ err }, 'Violação de integridade')
      return enviarProblema(
        req,
        res,
        409,
        'Operação conflita com dados existentes (registro duplicado ou em uso).',
      )
    }
    log.error({ err }, 'Erro não tratado')
    enviarProblema(req, res, 500, null)
  }
}

/** Rota inexistente: 404 no formato padrão do Spring Boot. */
export const naoEncontrado: RequestHandler = (req, res) => {
  enviarErroPadrao(req, res, 404)
}

interface Camada {
  route?: { methods: Record<string, boolean> }
  handle?: { stack?: Camada[] }
  match?: (caminho: string) => boolean
}

function metodosDoCaminho(pilha: Camada[] | undefined, caminho: string, achados: Set<string>): void {
  for (const c of pilha ?? []) {
    if (c.route) {
      if (c.match?.(caminho)) {
        for (const [m, ligado] of Object.entries(c.route.methods)) if (ligado && m !== '_all') achados.add(m.toUpperCase())
      }
    } else if (c.handle?.stack) {
      metodosDoCaminho(c.handle.stack, caminho, achados)
    }
  }
}

/**
 * Caminho existe com outro método → 405 + Allow (como o Spring). Precisa receber a app para
 * olhar as rotas registradas.
 */
export function metodoNaoPermitido(app: { router: { stack: unknown[] } }): RequestHandler {
  return (req, res, next) => {
    const metodos = new Set<string>()
    metodosDoCaminho(app.router.stack as Camada[], req.path, metodos)
    if (metodos.has('GET')) metodos.add('HEAD')
    if (metodos.size === 0) return next()
    res.setHeader('Allow', [...metodos].filter((m) => m !== 'HEAD').sort().join(', '))
    enviarErroPadrao(req, res, 405)
  }
}
