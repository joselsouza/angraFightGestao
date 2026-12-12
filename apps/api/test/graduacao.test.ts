import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ambienteDeTeste, loginEquipe } from './helpers.js'

const t = ambienteDeTeste()
let auth: string
const d = (s: string) => new Date(s + 'T00:00:00Z')

beforeEach(async () => {
  await t.limpar()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-20T15:00:00Z'))
  auth = await loginEquipe(t)
  await t.db.planos.createMany({
    data: [
      { id: 3n, nome: 'Faixa Azul', tipo: 'MENSALIDADE', valor: 120 },
      { id: 4n, nome: 'Faixa Roxa', tipo: 'MENSALIDADE', valor: 130 },
      { id: 5n, nome: 'Roxa bolsa', tipo: 'BOLSISTA', valor: 0 },
    ],
  })
  await t.db.plano_faixas.createMany({
    data: [
      { plano_id: 3n, faixa: 'AZUL' },
      { plano_id: 4n, faixa: 'ROXA' },
      { plano_id: 5n, faixa: 'ROXA' },
    ],
  })
})
afterEach(() => vi.useRealTimers())

async function criarAluno(dados: { nome: string; faixa: string; graus: number; ultima?: string; plano?: bigint }) {
  return t.db.alunos.create({
    data: {
      nome: dados.nome,
      faixa: dados.faixa,
      graus: dados.graus,
      plano_id: dados.plano ?? 3n,
      data_inicio: d('2020-01-10'),
      data_ultima_graduacao: dados.ultima ? d(dados.ultima) : null,
      graduacao_conferida: true,
    },
  })
}

describe('/api/graduacao', () => {
  it('regras: lista as 9 faixas em ordem e salva mantendo meses do grau quando omitido', async () => {
    const r = await request(t.app).put('/api/graduacao/regras/ROXA').set('Authorization', auth).send({ presencasMinimas: 60, mesesMinimos: 10 })
    expect(r.body).toEqual({ faixa: 'ROXA', presencasMinimas: 60, mesesMinimos: 10, mesesMinimosGrau: 8 })
    const lista = await request(t.app).get('/api/graduacao/regras').set('Authorization', auth)
    expect(lista.body.map((x: { faixa: string }) => x.faixa)).toEqual([
      'BRANCA', 'CINZA', 'AMARELA', 'LARANJA', 'VERDE', 'AZUL', 'ROXA', 'MARROM', 'PRETA',
    ])
    expect((await request(t.app).put('/api/graduacao/regras/ROSA').set('Authorization', auth).send({})).status).toBe(400)
  })

  it('status: aptos primeiro, depois percentual e nome; conta dias distintos de treino', async () => {
    const apto = await criarAluno({ nome: 'Zeca', faixa: 'AZUL', graus: 4, ultima: '2026-02-01' })
    await criarAluno({ nome: 'Bia', faixa: 'AZUL', graus: 1, ultima: '2026-09-20' })
    await criarAluno({ nome: 'Ana', faixa: 'AZUL', graus: 1, ultima: '2026-09-20' })
    const turma = await t.db.turmas.create({ data: { nome: 'T' } })
    await t.db.presencas.createMany({
      data: [
        { aluno_id: apto.id, data: d('2026-11-19'), origem: 'MANUAL', turma_id: turma.id },
        { aluno_id: apto.id, data: d('2026-11-19'), origem: 'MANUAL' },
        { aluno_id: apto.id, data: d('2026-01-01'), origem: 'MANUAL' },
      ],
    })
    const r = await request(t.app).get('/api/graduacao/status').set('Authorization', auth)
    expect(r.body.map((s: { nome: string; situacao: string; presencas: number }) => [s.nome, s.situacao, s.presencas])).toEqual([
      ['Zeca', 'APTO_EXAME_FAIXA', 1],
      ['Ana', 'AGUARDANDO_TEMPO', 0],
      ['Bia', 'AGUARDANDO_TEMPO', 0],
    ])
    const aptos = await request(t.app).get('/api/graduacao/status?somenteAptos=true').set('Authorization', auth)
    expect(aptos.body).toHaveLength(1)
    const um = await request(t.app).get(`/api/graduacao/status/aluno/${apto.id}`).set('Authorization', auth)
    expect(um.body).toEqual(r.body[0])
  })

  it('agendar exame: recusa quem ainda tem grau; agenda e desmarca quem está apto (port do Java)', async () => {
    const a = await criarAluno({ nome: 'Fulano', faixa: 'AZUL', graus: 2, ultima: '2026-02-20' })
    const recusa = await request(t.app).put(`/api/graduacao/${a.id}/exame`).set('Authorization', auth).send({ dataExame: '2026-11-25' })
    expect(recusa.body.detail).toBe('O aluno ainda tem grau a receber nesta faixa.')
    expect((await t.db.alunos.findUniqueOrThrow({ where: { id: a.id } })).data_exame_faixa).toBeNull()
    await t.db.alunos.update({ where: { id: a.id }, data: { graus: 4 } })
    const ok = await request(t.app).put(`/api/graduacao/${a.id}/exame`).set('Authorization', auth).send({ dataExame: '2026-11-25' })
    expect(ok.body).toMatchObject({ situacao: 'EXAME_AGENDADO', dataExame: '2026-11-25' })
    const desmarca = await request(t.app).put(`/api/graduacao/${a.id}/exame`).set('Authorization', auth).send({ dataExame: null })
    expect(desmarca.body.situacao).toBe('APTO_EXAME_FAIXA')
  })

  it('graduar: grava o histórico, atualiza o aluno e troca para o plano da nova faixa', async () => {
    const a = await criarAluno({ nome: 'Carlos', faixa: 'AZUL', graus: 4, ultima: '2026-01-01' })
    await t.db.alunos.update({ where: { id: a.id }, data: { data_exame_faixa: d('2026-11-21') } })
    const r = await request(t.app)
      .post('/api/graduacao')
      .set('Authorization', auth)
      .send({ alunoId: Number(a.id), faixaNova: 'ROXA', grausNova: 0, observacao: 'Exame ok' })
    expect(r.status).toBe(201)
    expect(r.body).toEqual({
      id: 1,
      alunoId: Number(a.id),
      alunoNome: 'Carlos',
      faixaAnterior: 'AZUL',
      grausAnterior: 4,
      faixaNova: 'ROXA',
      grausNova: 0,
      data: '2026-11-20',
      presencasNoPeriodo: 0,
      observacao: 'Exame ok',
      planoNovo: 'Faixa Roxa',
      avisoPlano: null,
    })
    const salvo = await t.db.alunos.findUniqueOrThrow({ where: { id: a.id } })
    expect([salvo.faixa, salvo.graus, Number(salvo.plano_id), salvo.data_exame_faixa]).toEqual(['ROXA', 0, 4, null])
    const igual = await request(t.app).post('/api/graduacao').set('Authorization', auth).send({ alunoId: Number(a.id), faixaNova: 'ROXA', grausNova: 0 })
    expect(igual.body.detail).toBe('A nova graduação é igual à atual.')
    const hist = await request(t.app).get(`/api/graduacao/historico?alunoId=${a.id}`).set('Authorization', auth)
    expect(hist.body).toHaveLength(1)
  })

  it('graduar com dois planos do mesmo tipo na faixa mantém o plano e avisa', async () => {
    await t.db.planos.create({ data: { id: 6n, nome: 'Roxa livre', tipo: 'MENSALIDADE', valor: 200 } })
    await t.db.plano_faixas.create({ data: { plano_id: 6n, faixa: 'ROXA' } })
    const a = await criarAluno({ nome: 'Gabi', faixa: 'AZUL', graus: 4, ultima: '2026-01-01' })
    const r = await request(t.app).post('/api/graduacao').set('Authorization', auth).send({ alunoId: Number(a.id), faixaNova: 'ROXA', grausNova: 0 })
    expect(r.body.planoNovo).toBeNull()
    expect(r.body.avisoPlano).toBe(
      'A faixa roxa tem 2 planos vinculados; o plano atual foi mantido. Confira o plano no cadastro do aluno.',
    )
    expect(Number((await t.db.alunos.findUniqueOrThrow({ where: { id: a.id } })).plano_id)).toBe(3)
  })
})
