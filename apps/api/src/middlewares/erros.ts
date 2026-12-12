import { STATUS_CODES } from 'node:http'
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express'
import type { Logger } from 'pino'
import { Prisma } from '../generated/prisma/client.js'
import { HttpErro, NaoEncontradoException, NegocioException, ValidacaoException } from '../lib/erros.js'
import { FORMATO_INVALIDO } from '../lib/validacao.js'

/** Resposta de erro no formato ProblemDetail (RFC 9457) que o Spring devolve. */
export function enviarProblema(req: Request, res: Response, status: number, detail?: string | null): void {
  const corpo: Record<string, unknown> = {
    type: 'about:blank',
    title: STATUS_CODES[status] ?? 'Error',
    status,
  }
  if (detail !== undefined && detail !== null) corpo.detail = detail
  corpo.instance = req.originalUrl.split('?')[0]
  res.status(status).type('application/problem+json').send(JSON.stringify(corpo))
}

/** SQLSTATE classe 23 (violação de integridade), venha de onde vier no erro do Prisma/pg. */
function ehViolacaoDeIntegridade(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (['P2002', 'P2003', 'P2004', 'P2011', 'P2014'].includes(e.code)) return true
  }
  let atual: unknown = e
  for (let i = 0; i < 5 && atual && typeof atual === 'object'; i++) {
    const o = atual as Record<string, unknown>
    const codigo = o.code ?? o.originalCode
    if (typeof codigo === 'string' && /^23\d{3}$/.test(codigo)) return true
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

/** Rota inexistente (o Spring responde 404 "No static resource ..."). */
export const naoEncontrado: RequestHandler = (req, res) => {
  const caminho = req.path.replace(/^\//, '')
  enviarProblema(req, res, 404, `No static resource ${caminho}.`)
}
