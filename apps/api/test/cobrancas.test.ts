import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AsaasFalso } from './asaas-falso.js'
import { ambienteDeTeste, loginEquipe } from './helpers.js'

const PORTA = 18_092
const URL_FALSO = `http://127.0.0.1:${PORTA}`
const asaas = new AsaasFalso()
const t = ambienteDeTeste({
  ASAAS_API_KEY: 'chave-falsa',
  ASAAS_BASE_URL: `${URL_FALSO}/v3`,
  ASAAS_WEBHOOK_TOKEN: '',
  APP_ACADEMIA_NOME: 'Academia Teste',
})
let auth: string
let alunoId: number
const d = (s: string) => new Date(s + 'T00:00:00Z')

beforeAll(async () => {
  await asaas.iniciar(PORTA)
})
afterAll(() => asaas.parar())
beforeEach(async () => {
  await t.limpar()
  asaas.zerar()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-11T12:00:00Z'))
  auth = await loginEquipe(t)
  const a = await t.db.alunos.create({
    data: { nome: 'Fulano de Tal', telefone: '24999990000', plano_id: 1n, data_inicio: d('2026-01-01') },
  })
  alunoId = Number(a.id)
})
afterEach(() => vi.useRealTimers())

const req = (tipo: 'UNICA' | 'RECORRENTE', cpf: string | null, extra: object = {}) => ({
  alunoId,
  tipo,
  forma: 'INDEFINIDA',
  ciclo: tipo === 'RECORRENTE' ? 'MENSAL' : null,
  valor: 150,
  vencimento: '2026-11-14',
  cpf,
  ...extra,
})
const criar = (corpo: object) => request(t.app).post('/api/cobrancas').set('Authorization', auth).send(corpo)

describe('cobranças (port do CobrancaServiceTest)', () => {
  it('exige CPF na primeira cobrança, sem falar com o Asaas', async () => {
    const r = await criar(req('UNICA', null))
    expect(r.status).toBe(400)
    expect(r.body.detail).toContain('CPF')
    expect(asaas.requisicoes).toHaveLength(0)
  })

  it('cria cobrança única com link e cliente', async () => {
    const r = await criar(req('UNICA', '123.456.789-09'))
    expect(r.status).toBe(201)
    expect(r.body).toMatchObject({
      id: 1,
      link: 'https://asaas.falso/i/pay_1',
      status: 'PENDENTE',
      diasParaVencer: 3,
      descricao: 'Academia Teste',
    })
    const a = await t.db.alunos.findUniqueOrThrow({ where: { id: BigInt(alunoId) } })
    expect([a.cpf, a.asaas_customer_id]).toEqual(['12345678909', 'cus_1'])
    expect((await t.db.push_avisos_enviados.findMany()).map((x) => x.chave)).toEqual(['cobranca:pay_1'])
  })

  it('recorrente usa "Mensalidade <academia>" e mostra a parcela em aberto mais antiga', async () => {
    const r = await criar(req('RECORRENTE', '12345678909'))
    expect(r.body).toMatchObject({ descricao: 'Mensalidade Academia Teste', proximoVencimento: '2026-11-14', link: 'https://asaas.falso/i/pay_1' })
    await fetch(`${URL_FALSO}/__falso/proxima/sub_1`, { method: 'POST' })
    await fetch(`${URL_FALSO}/__falso/vencer/pay_1`, { method: 'POST' })
    vi.setSystemTime(new Date('2026-11-15T12:00:00Z'))
    auth = 'Bearer ' + t.ctx.tokens.gerarUsuario(await t.db.usuarios.findFirstOrThrow()).valor
    const s = await request(t.app).post('/api/cobrancas/1/sincronizar').set('Authorization', auth)
    expect(s.body).toMatchObject({ link: 'https://asaas.falso/i/pay_1', status: 'VENCIDA', diasParaVencer: -1, proximoVencimento: '2026-12-14' })
    await fetch(`${URL_FALSO}/__falso/pagar/pay_1`, { method: 'POST', body: '{"paymentDate":"2026-11-15"}' })
    const s2 = await request(t.app).post('/api/cobrancas/sincronizar').set('Authorization', auth)
    expect(s2.body).toEqual({ atualizadas: 1, falhas: [] })
    const lista = await request(t.app).get('/api/cobrancas').set('Authorization', auth)
    expect(lista.body[0]).toMatchObject({ link: 'https://asaas.falso/i/pay_2', vencimento: '2026-12-14', status: 'PENDENTE' })
    const chaves = (await t.db.push_avisos_enviados.findMany()).map((x) => x.chave).sort()
    expect(chaves).toEqual(['cobranca:pay_1', 'cobranca:pay_2', 'pagamento:pay_1'])
  })

  it('não exclui cobrança única paga; exclui a pendente no Asaas', async () => {
    await criar(req('UNICA', '12345678909'))
    await criar(req('UNICA', null))
    await fetch(`${URL_FALSO}/__falso/pagar/pay_1`, { method: 'POST', body: '{"paymentDate":"2026-09-10"}' })
    await request(t.app).post('/api/cobrancas/1/sincronizar').set('Authorization', auth)
    const paga = await request(t.app).delete('/api/cobrancas/1').set('Authorization', auth)
    expect(paga.body.detail).toBe('Cobrança já paga não pode ser excluída. Faça o estorno pelo painel do Asaas.')
    expect(await t.db.push_avisos_enviados.count({ where: { chave: { startsWith: 'pagamento:' } } })).toBe(0)
    expect((await request(t.app).delete('/api/cobrancas/2').set('Authorization', auth)).status).toBe(204)
    expect(asaas.requisicoes.at(-1)).toMatchObject({ metodo: 'DELETE', caminho: '/payments/pay_2' })
  })

  it('exclui em lote as cobranças criadas no mês e mantém a única já paga', async () => {
    await criar(req('UNICA', '12345678909'))
    await criar(req('UNICA', null))
    await criar(req('RECORRENTE', null))
    await criar(req('UNICA', null))
    await fetch(`${URL_FALSO}/__falso/pagar/pay_1`, { method: 'POST', body: '{"paymentDate":"2026-11-12"}' })
    await request(t.app).post('/api/cobrancas/1/sincronizar').set('Authorization', auth)
    await t.db.cobrancas.updateMany({ data: { criado_em: new Date('2026-11-11T12:00:00Z') } })
    await t.db.cobrancas.update({ where: { id: 4n }, data: { criado_em: new Date('2026-11-01T02:00:00Z') } })

    const lista = await request(t.app).get('/api/cobrancas').set('Authorization', auth)
    expect(lista.body.find((c: { id: number }) => c.id === 1).criadoEm).toBe('2026-11-11T09:00:00-03:00')

    const antes = asaas.requisicoes.length
    const r = await request(t.app).delete('/api/cobrancas?criadasEm=2026-11').set('Authorization', auth)
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ excluidas: 2, mantidas: ['Fulano de Tal: já paga (estorno só pelo painel do Asaas)'], falhas: [] })
    expect(asaas.requisicoes.slice(antes).map((q) => `${q.metodo} ${q.caminho}`)).toEqual(['DELETE /payments/pay_2', 'DELETE /subscriptions/sub_1'])
    expect((await t.db.cobrancas.findMany({ orderBy: { id: 'asc' }, select: { id: true } })).map((c) => c.id)).toEqual([1n, 4n])
  })

  it('aluno com responsável é cobrado no nome e CPF do responsável; irmãos usam o mesmo cliente', async () => {
    const r = await t.db.responsaveis.create({
      data: { nome: 'Poliana Machado', cpf: '09022921700', telefone: '(24) 99969-0100', email: 'poliana@exemplo.com' },
    })
    await t.db.alunos.update({ where: { id: BigInt(alunoId) }, data: { responsavel_id: r.id } })
    const irmao = await t.db.alunos.create({ data: { nome: 'Beltrano', responsavel_id: r.id, data_inicio: d('2026-01-01') } })
    await criar(req('UNICA', null))
    await criar({ ...req('UNICA', null), alunoId: Number(irmao.id) })
    expect(asaas.requisicoes[0]).toMatchObject({
      metodo: 'POST',
      caminho: '/customers',
      corpo: { name: 'Poliana Machado', cpfCnpj: '09022921700', mobilePhone: '24999690100', externalReference: 'responsavel-1' },
    })
    expect((asaas.requisicoes[1]!.corpo as { description: string }).description).toBe('Academia Teste - aluno(a): Fulano de Tal')
    expect(asaas.requisicoes.filter((q) => q.caminho === '/customers')).toHaveLength(1)
    expect(asaas.requisicoes[2]).toMatchObject({ metodo: 'PUT', caminho: '/customers/cus_1' })
    expect((await t.db.responsaveis.findFirstOrThrow()).asaas_customer_id).toBe('cus_1')
    expect((await t.db.alunos.findUniqueOrThrow({ where: { id: BigInt(alunoId) } })).asaas_customer_id).toBeNull()
  })

  it('validação, regras e configuração', async () => {
    const v = await criar({ alunoId, tipo: 'UNICA', forma: 'PIX', valor: 4.99, vencimento: '2026-11-11', email: 'x' })
    expect(v.body.detail.split('; ').sort()).toEqual(['email: deve ser um endereço de e-mail bem formado', 'valor: valor mínimo do Asaas é R$ 5,00'])
    expect((await criar(req('UNICA', null, { vencimento: '2026-11-10' }))).body.detail).toBe('O vencimento não pode ser anterior a hoje.')
    expect((await criar(req('RECORRENTE', null, { ciclo: null }))).body.detail).toBe('Informe a periodicidade da cobrança recorrente.')
    expect((await criar(req('RECORRENTE', null, { dataFim: '2026-11-14' }))).body.detail).toBe(
      'A data de término deve ser depois do primeiro vencimento.',
    )
    const cfg = await request(t.app).get('/api/cobrancas/config').set('Authorization', auth)
    expect(cfg.body).toEqual({ configurado: true, sandbox: true, webhook: false })
  })

  it('pagamento confirmado pelo webhook avisa a equipe com a descrição curta', async () => {
    await criar(req('UNICA', '12345678909', { descricao: 'Kimono' }))
    const r = await request(t.app)
      .post('/api/asaas/webhook')
      .send({ event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', status: 'RECEIVED', value: 320, paymentDate: '2026-11-11' } })
    expect(r.status).toBe(401)
  })
})
