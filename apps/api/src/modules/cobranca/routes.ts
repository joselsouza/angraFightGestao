import { timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import type { Contexto } from '../../contexto.js'
import { idDoCaminho, parametroAnoMesObrigatorio } from '../../lib/http.js'
import { FORMATO_INVALIDO, data, enumeracao, lerCorpo, numero, objeto, texto } from '../../lib/validacao.js'
import { ValidacaoException } from '../../lib/erros.js'
import { FinanceiroService } from '../financeiro/service.js'
import type { Evento, Pagamento } from './asaas.js'
import { situacao } from './cobrador.js'
import { CICLOS_COBRANCA, CobrancaService, FORMAS_COBRANCA, TIPOS_COBRANCA, type CobrancaRequest } from './service.js'

const CobrancaSchema = objeto({
  alunoId: numero({ naoNulo: true, inteiro: true }),
  tipo: enumeracao(TIPOS_COBRANCA, { naoNulo: true }),
  forma: enumeracao(FORMAS_COBRANCA, { naoNulo: true }),
  ciclo: enumeracao(CICLOS_COBRANCA),
  valor: numero({ naoNulo: true, minDecimal: '5.00', msgMinDecimal: 'valor mínimo do Asaas é R$ 5,00' }),
  vencimento: data({ naoNulo: true }),
  dataFim: data(),
  descricao: texto({ max: 255 }),
  cpf: texto(),
  email: texto({ email: true, max: 160 }),
})

const textoLivre = z
  .union([z.string(), z.number(), z.boolean(), z.null()])
  .optional()
  .transform((v) => (v === undefined || v === null ? null : String(v)))
const PagamentoEvento = z.object({
  id: textoLivre,
  subscription: textoLivre,
  status: textoLivre,
  value: z
    .union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/), z.null()])
    .optional()
    .transform((v) => (v === undefined || v === null ? null : Number(v))),
  dueDate: textoLivre,
  invoiceUrl: textoLivre,
  paymentDate: textoLivre,
  clientPaymentDate: textoLivre,
  deleted: z.union([z.boolean(), z.enum(['true', 'false']), z.null()]).optional().transform((v) => (v === undefined || v === null ? null : v === true || v === 'true')),
  billingType: textoLivre,
  externalReference: textoLivre,
})
const EventoSchema = z.object({
  id: textoLivre,
  event: textoLivre,
  payment: PagamentoEvento.nullable().optional().transform((v) => v ?? null),
})

function mesmoToken(esperado: Buffer, recebido: string): boolean {
  const b = Buffer.from(recebido, 'utf8')
  return b.length === esperado.length && timingSafeEqual(b, esperado)
}

export function rotasCobrancas(ctx: Contexto): Router {
  const r = Router()
  const service = new CobrancaService(ctx)
  const financeiro = new FinanceiroService(ctx)
  const t = ctx.env.ASAAS_WEBHOOK_TOKEN
  const token = !t || t.trim() === '' ? null : Buffer.from(t, 'utf8')

  r.get('/api/cobrancas', async (_req, res) => {
    res.json(await service.listar())
  })

  r.get('/api/cobrancas/config', (_req, res) => {
    res.json(service.config())
  })

  r.post('/api/cobrancas', async (req, res) => {
    const corpo = lerCorpo(CobrancaSchema, req.body) as CobrancaRequest
    res.status(201).json(await service.criar(corpo))
  })

  r.post('/api/cobrancas/sincronizar', async (_req, res) => {
    res.json(await service.sincronizarTodas())
  })

  r.delete('/api/cobrancas', async (req, res) => {
    res.json(await service.excluirCriadasNoMes(parametroAnoMesObrigatorio(req, 'criadasEm')))
  })

  r.delete('/api/cobrancas/:id', async (req, res) => {
    await service.excluir(idDoCaminho(req))
    res.status(204).end()
  })

  r.post('/api/cobrancas/:id/sincronizar', async (req, res) => {
    res.json(await service.sincronizarUma(idDoCaminho(req)))
  })

  r.post('/api/asaas/webhook', async (req, res) => {
    const lido = EventoSchema.safeParse(req.body)
    if (!lido.success) throw new ValidacaoException(FORMATO_INVALIDO)
    const recebido = req.header('asaas-access-token')
    if (token === null || recebido === undefined || !mesmoToken(token, recebido)) {
      res.status(401).end()
      return
    }
    const evento = lido.data as Evento
    try {
      const p: Pagamento | null = evento.payment ?? null
      const mensalidade = !!p?.id && (await financeiro.aoReceberPagamentoAsaas(p.id, situacao(p)))
      if (!mensalidade) await service.aoReceberEvento(evento)
    } catch (e) {
      ctx.log.error({ err: e }, `Falha ao processar evento ${evento.event} do Asaas`)
    }
    res.status(200).end()
  })

  return r
}
