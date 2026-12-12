import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { real } from '../src/modules/push/avisos.js'
import { AsaasFalso } from './asaas-falso.js'
import { ambienteDeTeste, loginEquipe } from './helpers.js'

const PORTA = 18_091
const asaas = new AsaasFalso()
const t = ambienteDeTeste({
  ASAAS_API_KEY: 'chave-falsa',
  ASAAS_BASE_URL: `http://127.0.0.1:${PORTA}/v3`,
  ASAAS_WEBHOOK_TOKEN: 'token-do-webhook',
  APP_ACADEMIA_NOME: 'Academia Teste',
  APP_FINANCEIRO_INICIO_COBRANCA: '2026-12',
})
let auth: string
const d = (s: string) => new Date(s + 'T00:00:00Z')

beforeAll(async () => {
  await asaas.iniciar(PORTA)
})
afterAll(() => asaas.parar())
beforeEach(async () => {
  await t.limpar()
  asaas.zerar()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-01T12:00:00Z'))
  auth = await loginEquipe(t)
  await t.db.alunos.createMany({
    data: [
      { nome: 'Ana', cpf: '12345678909', plano_id: 1n, data_inicio: d('2026-01-01'), telefone: '(24) 99999-0000' },
      { nome: 'Bruno', plano_id: 1n, data_inicio: d('2026-01-01'), dia_vencimento: 25 },
      { nome: 'Caio', plano_id: 2n, data_inicio: d('2026-01-01') },
    ],
  })
})
afterEach(() => vi.useRealTimers())

const post = (url: string, corpo?: object) => {
  const r = request(t.app).post(url).set('Authorization', auth)
  return corpo ? r.send(corpo) : r
}
const webhook = (corpo: object, token = 'token-do-webhook') =>
  request(t.app).post('/api/asaas/webhook').set('asaas-access-token', token).send(corpo)

describe('mensalidades (port do FinanceiroAsaasTest)', () => {
  it('gera com vencimento no dia 10 e emite link só para quem tem CPF; bolsista fica isento', async () => {
    const r = await post('/api/financeiro/mensalidades/gerar?competencia=2026-12')
    expect(r.body).toEqual({
      competencia: '2026-12',
      criadas: 2,
      jaExistentes: 0,
      bolsistasIsentos: 1,
      links: { gerados: 1, semCpf: 1, falhas: [] },
    })
    const pagamento = asaas.requisicoes.find((q) => q.caminho === '/payments')!
    expect(pagamento.corpo).toMatchObject({
      customer: 'cus_1',
      billingType: 'UNDEFINED',
      value: 150,
      dueDate: '2026-12-10',
      description: 'Mensalidade Academia Teste - dezembro/2026',
      externalReference: 'mensalidade-1',
    })
    expect(asaas.requisicoes[0]!.corpo).toEqual({
      name: 'Ana',
      cpfCnpj: '12345678909',
      mobilePhone: '24999990000',
      externalReference: 'aluno-1',
      notificationDisabled: true,
    })
    const ms = await t.db.mensalidades.findMany({ orderBy: { id: 'asc' } })
    expect(ms.map((m) => [m.vencimento.toISOString().slice(0, 10), m.link_pagamento])).toEqual([
      ['2026-12-10', 'https://asaas.falso/i/pay_1'],
      ['2026-12-10', null],
    ])
    expect((await t.db.alunos.findFirstOrThrow({ where: { nome: 'Ana' } })).asaas_customer_id).toBe('cus_1')
    const again = await post('/api/financeiro/mensalidades/gerar?competencia=2026-12')
    expect(again.body).toMatchObject({ criadas: 0, jaExistentes: 2 })
  })

  it('exclui em lote as criadas no mês (fuso da academia), mantém as pagas e remove no Asaas', async () => {
    await post('/api/financeiro/mensalidades/gerar')
    await post('/api/financeiro/mensalidades/2/pagar', { formaPagamento: 'DINHEIRO' })
    await t.db.mensalidades.updateMany({ data: { criado_em: new Date('2026-12-01T12:00:00Z') } })
    await t.db.mensalidades.create({
      data: { aluno_id: 2n, competencia: d('2026-11-01'), valor: 150, vencimento: d('2026-11-10'), criado_em: new Date('2026-12-01T02:59:00Z') },
    })
    await t.db.mensalidades.create({
      data: { aluno_id: 2n, competencia: d('2027-01-01'), valor: 150, vencimento: d('2027-01-10'), criado_em: new Date('2026-12-31T23:00:00Z') },
    })
    const del = (simular: boolean) =>
      request(t.app).delete(`/api/financeiro/mensalidades?criadasEm=2026-12&simular=${simular}`).set('Authorization', auth)

    const previa = await del(true)
    expect(previa.body).toEqual({ mes: '2026-12', simulacao: true, excluidas: 2, valor: 300, pagasMantidas: 1, falhas: [] })
    expect(await t.db.mensalidades.count()).toBe(4)

    const antes = asaas.requisicoes.length
    const r = await del(false)
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ mes: '2026-12', simulacao: false, excluidas: 2, valor: 300, pagasMantidas: 1, falhas: [] })
    expect(asaas.requisicoes.slice(antes)).toEqual([expect.objectContaining({ metodo: 'DELETE', caminho: '/payments/pay_1' })])
    const restantes = await t.db.mensalidades.findMany({ orderBy: { id: 'asc' }, select: { id: true, status: true } })
    expect(restantes).toEqual([{ id: 2n, status: 'PAGO' }, { id: 3n, status: 'PENDENTE' }])

    const invalido = await request(t.app).delete('/api/financeiro/mensalidades?criadasEm=12-2026').set('Authorization', auth)
    expect(invalido.body.detail).toBe('Mês inválido. Use o formato AAAA-MM.')
  })

  it('não gera antes do início da cobrança', async () => {
    const r = await post('/api/financeiro/mensalidades/gerar?competencia=2026-11')
    expect(r.status).toBe(400)
    expect(r.body.detail).toBe('As mensalidades começam a ser cobradas em dezembro/2026.')
    expect(await t.db.mensalidades.count()).toBe(0)
  })

  it('pagamento no Asaas (webhook) dá baixa na mensalidade e avisa a equipe uma vez', async () => {
    await post('/api/financeiro/mensalidades/gerar')
    const evento = {
      event: 'PAYMENT_RECEIVED',
      payment: { id: 'pay_1', status: 'RECEIVED', value: 150, billingType: 'CREDIT_CARD', paymentDate: '2026-12-05' },
    }
    expect((await webhook(evento, 'errado')).status).toBe(401)
    expect((await webhook(evento)).status).toBe(200)
    const m = await t.db.mensalidades.findUniqueOrThrow({ where: { id: 1n } })
    expect([m.status, m.forma_pagamento, m.data_pagamento?.toISOString().slice(0, 10), m.observacao]).toEqual([
      'PAGO',
      'CARTAO',
      '2026-12-05',
      'Recebido pelo Asaas',
    ])
    await webhook(evento)
    const avisos = await t.db.push_avisos_enviados.findMany({ orderBy: { chave: 'asc' } })
    expect(avisos.map((a) => a.chave)).toEqual(['mensalidade:1', 'mensalidade:2', 'pagamento:pay_1'])
  })

  it('receber em dinheiro cancela o link no Asaas e não avisa', async () => {
    await post('/api/financeiro/mensalidades/gerar')
    const r = await post('/api/financeiro/mensalidades/1/pagar', { formaPagamento: 'DINHEIRO' })
    expect(r.body).toMatchObject({ status: 'PAGO', formaPagamento: 'DINHEIRO', dataPagamento: '2026-12-01', link: null })
    expect(asaas.requisicoes.at(-1)).toMatchObject({ metodo: 'DELETE', caminho: '/payments/pay_1' })
    expect(await t.db.push_avisos_enviados.count({ where: { chave: { startsWith: 'pagamento:' } } })).toBe(0)
    expect((await post('/api/financeiro/mensalidades/1/cancelar')).body.detail).toBe('Estorne o pagamento antes de cancelar.')
    expect((await post('/api/financeiro/mensalidades/1/estornar')).body.status).toBe('PENDENTE')
  })

  it('sincroniza com o Asaas e lista inadimplentes e resumo', async () => {
    await post('/api/financeiro/mensalidades/gerar')
    await fetch(`http://127.0.0.1:${PORTA}/__falso/pagar/pay_1`, { method: 'POST', body: '{"paymentDate":"2026-12-02"}' })
    const s = await post('/api/financeiro/asaas/sincronizar')
    expect(s.body).toEqual({ verificadas: 1, pagas: 1, falhas: [] })
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'))
    auth = 'Bearer ' + t.ctx.tokens.gerarUsuario(await t.db.usuarios.findFirstOrThrow()).valor
    const inad = await request(t.app).get('/api/financeiro/inadimplentes').set('Authorization', auth)
    expect(inad.body.map((m: { alunoNome: string; atrasada: boolean }) => [m.alunoNome, m.atrasada])).toEqual([['Bruno', true]])
    const resumo = await request(t.app).get('/api/financeiro/resumo').set('Authorization', auth)
    expect(resumo.body).toEqual({
      competencia: '2026-12',
      previsto: 300,
      recebido: 150,
      pendente: 150,
      atrasado: 150,
      qtdPagas: 1,
      qtdPendentes: 1,
      qtdAtrasadas: 1,
      bolsistasAtivos: 1,
    })
  })

  it('link avulso pede CPF e grava o informado; erros de parâmetro seguem o Java', async () => {
    await post('/api/financeiro/mensalidades/gerar')
    const r = await post('/api/financeiro/mensalidades/2/link', { cpf: '529.982.247-25' })
    expect(r.body).toMatchObject({ alunoNome: 'Bruno', alunoComCpf: true, link: 'https://asaas.falso/i/pay_2' })
    const lista = await request(t.app).get('/api/financeiro/mensalidades?competencia=abc').set('Authorization', auth)
    expect(lista.body.detail).toBe('Data inválida: abc')
    const status = await request(t.app).get('/api/financeiro/mensalidades?status=XX').set('Authorization', auth)
    expect(status.body).toMatchObject({ status: 400, error: 'Bad Request' })
    const valid = await post('/api/financeiro/mensalidades/1/pagar', { valor: -1 })
    expect(valid.body.detail.split('; ').sort()).toEqual([
      'formaPagamento: não deve ser nulo',
      'valor: deve ser maior que ou igual a 0.00',
    ])
  })

  it('formata reais como o NumberFormat do Java', () => {
    expect(real(1500.5)).toBe('R$ 1.500,50')
  })
})
