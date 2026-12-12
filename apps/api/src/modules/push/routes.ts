import { Router, type Request } from 'express'
import { z } from 'zod'
import type { Contexto } from '../../contexto.js'
import { HttpErro, ValidacaoException } from '../../lib/erros.js'
import { quem } from '../../lib/http.js'
import { FORMATO_INVALIDO } from '../../lib/validacao.js'
import { alunoDoToken } from '../portal/routes.js'
import type { Inscricao } from './service.js'

// @RequestBody sem @Valid: só o formato é conferido; os campos podem faltar.
const textoLivre = z
  .union([z.string(), z.number(), z.boolean(), z.null()])
  .optional()
  .transform((v) => (v === undefined || v === null ? null : String(v)))
const InscricaoSchema = z.object({ endpoint: textoLivre, p256dh: textoLivre, auth: textoLivre })
const EndpointSchema = z.object({ endpoint: textoLivre })

function ler<S extends z.ZodType>(schema: S, corpo: unknown): z.output<S> {
  const r = schema.safeParse(corpo)
  if (!r.success) throw new ValidacaoException(FORMATO_INVALIDO)
  return r.data
}

function usuarioDoToken(req: Request): bigint {
  const uid = quem(req).uid
  if (typeof uid !== 'number') throw new HttpErro(500)
  return BigInt(uid)
}

export function rotasPush(ctx: Contexto): Router {
  const r = Router()
  const push = ctx.push

  r.get('/api/push/chave', async (_req, res) => {
    res.json({ chavePublica: await push.chavePublica() })
  })

  r.post('/api/push/inscricao', async (req, res) => {
    await push.inscrever(ler(InscricaoSchema, req.body) as Inscricao, usuarioDoToken(req), null)
    res.status(204).end()
  })
  r.post('/api/push/inscricao/remover', async (req, res) => {
    await push.remover(ler(EndpointSchema, req.body).endpoint, usuarioDoToken(req), null)
    res.status(204).end()
  })
  r.post('/api/push/teste', (req, res) => {
    push.paraUsuario(usuarioDoToken(req), {
      titulo: 'Notificações ativadas',
      corpo: 'Você será avisado quando um pagamento for confirmado.',
      url: '/',
      tag: 'teste',
    })
    res.status(204).end()
  })

  r.post('/api/aluno/push/inscricao', async (req, res) => {
    await push.inscrever(ler(InscricaoSchema, req.body) as Inscricao, null, alunoDoToken(req))
    res.status(204).end()
  })
  r.post('/api/aluno/push/inscricao/remover', async (req, res) => {
    await push.remover(ler(EndpointSchema, req.body).endpoint, null, alunoDoToken(req))
    res.status(204).end()
  })
  r.post('/api/aluno/push/teste', (req, res) => {
    push.paraAluno(alunoDoToken(req), {
      titulo: 'Notificações ativadas',
      corpo: 'Você será avisado quando houver uma nova mensalidade ou cobrança.',
      url: '/financeiro',
      tag: 'teste',
    })
    res.status(204).end()
  })

  return r
}
