import { Router } from 'express'
import type { Contexto } from '../../contexto.js'
import { anoMesDe } from '../../lib/data.js'
import { idDoCaminho, parametroAnoMes, parametroAnoMesObrigatorio, parametroBooleano, parametroEnum } from '../../lib/http.js'
import { data, enumeracao, lerCorpo, numero, objeto, texto } from '../../lib/validacao.js'
import { FinanceiroService, FORMAS_PAGAMENTO, STATUS_MENSALIDADE, type PagamentoRequest } from './service.js'

const PagamentoSchema = objeto({
  formaPagamento: enumeracao(FORMAS_PAGAMENTO, { naoNulo: true }),
  dataPagamento: data(),
  valor: numero({ minDecimal: '0.00' }),
  observacao: texto(),
})

const LinkSchema = objeto({ cpf: texto() })

export function rotasFinanceiro(ctx: Contexto): Router {
  const r = Router()
  const service = new FinanceiroService(ctx)
  const competencia = (req: Parameters<typeof parametroAnoMes>[0]) =>
    parametroAnoMes(req, 'competencia', () => anoMesDe(service.hoje()))
  const base = '/api/financeiro'

  r.get(`${base}/mensalidades`, async (req, res) => {
    const c = competencia(req)
    const status = parametroEnum(req, 'status', STATUS_MENSALIDADE)
    res.json(await service.listar(c, status, parametroBooleano(req, 'atrasadas')))
  })

  r.get(`${base}/mensalidades/aluno/:alunoId`, async (req, res) => {
    res.json(await service.doAluno(idDoCaminho(req, 'alunoId')))
  })

  r.post(`${base}/mensalidades/gerar`, async (req, res) => {
    res.json(await service.gerar(competencia(req)))
  })

  r.post(`${base}/mensalidades/links`, async (req, res) => {
    res.json(await service.gerarLinks(competencia(req)))
  })

  r.delete(`${base}/mensalidades`, async (req, res) => {
    const mes = parametroAnoMesObrigatorio(req, 'criadasEm')
    res.json(await service.excluirCriadasNoMes(mes, parametroBooleano(req, 'simular') ?? false))
  })

  r.post(`${base}/mensalidades/:id/pagar`, async (req, res) => {
    const id = idDoCaminho(req)
    const corpo = lerCorpo(PagamentoSchema, req.body) as PagamentoRequest
    res.json(await service.pagar(id, corpo))
  })

  r.post(`${base}/mensalidades/:id/estornar`, async (req, res) => {
    res.json(await service.estornar(idDoCaminho(req)))
  })

  r.post(`${base}/mensalidades/:id/cancelar`, async (req, res) => {
    res.json(await service.cancelar(idDoCaminho(req)))
  })

  r.post(`${base}/mensalidades/:id/link`, async (req, res) => {
    const id = idDoCaminho(req)
    const corpo = req.body === undefined ? { cpf: null } : lerCorpo(LinkSchema, req.body)
    res.json(await service.gerarLink(id, corpo.cpf))
  })

  r.post(`${base}/asaas/sincronizar`, async (_req, res) => {
    res.json(await service.sincronizarAsaas())
  })

  r.get(`${base}/inadimplentes`, async (_req, res) => {
    res.json(await service.inadimplentes())
  })

  r.get(`${base}/resumo`, async (req, res) => {
    res.json(await service.resumo(competencia(req)))
  })

  return r
}
