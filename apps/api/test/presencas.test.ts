import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gravarDescritor } from '../src/modules/aluno/repositorio.js'
import { ambienteDeTeste, loginEquipe } from './helpers.js'

const t = ambienteDeTeste()
let auth: string
const vetor = (b: number) => Array<number>(128).fill(b)

beforeEach(async () => {
  await t.limpar()
  // "Hoje" fixo: 12/12/2026 10h em São Paulo
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-12T13:00:00Z'))
  auth = await loginEquipe(t, 'INSTRUTOR')
  const adulto = await t.db.turmas.create({ data: { nome: 'Adulto' } })
  await t.db.turma_horarios.createMany({
    data: [
      { turma_id: adulto.id, dia_semana: 1, inicio: new Date('1970-01-01T19:00:00Z'), fim: new Date('1970-01-01T20:00:00Z') },
      { turma_id: adulto.id, dia_semana: 3, inicio: new Date('1970-01-01T19:00:00Z'), fim: new Date('1970-01-01T20:00:00Z') },
    ],
  })
  await t.db.turmas.create({ data: { nome: 'Infantil' } })
  for (const [nome, b, consentimento] of [
    ['Carlos', 0.1, true],
    ['Bianca', 0.3, true],
    ['Ana', 0.5, false],
  ] as const) {
    const a = await t.db.alunos.create({ data: { nome, consentimento_biometria: consentimento, foto_miniatura: `mini-${nome}` } })
    await gravarDescritor(t.db, a.id, vetor(b))
  }
})
afterEach(() => vi.useRealTimers())

const salvar = (corpo: object) => request(t.app).post('/api/presencas/salvar').set('Authorization', auth).send(corpo)

describe('/api/presencas/salvar', () => {
  it('grava a chamada, ignora aluno repetido e arredonda a confiança (HALF_UP, 4 casas)', async () => {
    const r = await salvar({
      data: '2026-12-12',
      turmaId: 1,
      horarioId: 1,
      itens: [{ alunoId: 1, origem: 'RECONHECIMENTO_FACIAL', confianca: 0.876549 }, { alunoId: 2 }, { alunoId: 2 }],
    })
    expect(r.body).toEqual({ data: '2026-12-12', turmaId: 1, turmaNome: 'Adulto', adicionadas: 2, removidas: 0, totalNoDia: 2 })
    const salvas = await t.db.presencas.findMany({ orderBy: { aluno_id: 'asc' } })
    expect(salvas.map((p) => [p.origem, p.confianca?.toString() ?? null, Number(p.turma_horario_id)])).toEqual([
      ['RECONHECIMENTO_FACIAL', '0.8765', 1],
      ['MANUAL', null, 1],
    ])
  })

  it('remover ausentes e trocar o horário de quem já estava', async () => {
    await salvar({ data: '2026-12-12', turmaId: 1, horarioId: 1, itens: [{ alunoId: 1 }, { alunoId: 2 }] })
    const r = await salvar({ data: '2026-12-12', turmaId: 1, horarioId: 2, removerAusentes: true, itens: [{ alunoId: 1 }, { alunoId: 3 }] })
    expect(r.body).toMatchObject({ adicionadas: 1, removidas: 1, totalNoDia: 2 })
    const salvas = await t.db.presencas.findMany({ orderBy: { aluno_id: 'asc' } })
    expect(salvas.map((p) => [Number(p.aluno_id), Number(p.turma_horario_id)])).toEqual([
      [1, 2],
      [3, 2],
    ])
  })

  it('regras: turma obrigatória, sem data futura, horário da própria turma, aluno existente (tudo ou nada)', async () => {
    expect((await salvar({ data: '2026-12-12', itens: [] })).body.detail).toBe('turmaId: Escolha a turma da chamada.')
    expect((await salvar({ data: '2026-12-13', turmaId: 1, itens: [] })).body.detail).toBe(
      'Não é possível salvar presença em data futura.',
    )
    const outra = await t.db.turma_horarios.create({
      data: { turma_id: 2n, dia_semana: 2, inicio: new Date('1970-01-01T17:00:00Z'), fim: new Date('1970-01-01T18:00:00Z') },
    })
    expect((await salvar({ data: '2026-12-12', turmaId: 1, horarioId: Number(outra.id), itens: [] })).body.detail).toBe(
      'Este horário não é da turma Adulto.',
    )
    const r = await salvar({ data: '2026-12-12', turmaId: 1, itens: [{ alunoId: 1 }, { alunoId: 99 }] })
    expect(r.status).toBe(404)
    expect(await t.db.presencas.count()).toBe(0)
  })
})

describe('GET /api/presencas', () => {
  it('padrão é hoje; período em ordem de data desc e nome; filtro por turma; erros de data', async () => {
    await salvar({ data: '2026-12-11', turmaId: 1, itens: [{ alunoId: 3 }] })
    await salvar({ data: '2026-12-12', turmaId: 1, itens: [{ alunoId: 1 }, { alunoId: 2 }] })
    await salvar({ data: '2026-12-12', turmaId: 2, itens: [{ alunoId: 3 }] })
    const hoje = await request(t.app).get('/api/presencas').set('Authorization', auth)
    expect(hoje.body.map((p: { alunoNome: string }) => p.alunoNome)).toEqual(['Ana', 'Bianca', 'Carlos'])
    const periodo = await request(t.app).get('/api/presencas?inicio=2026-12-11&fim=2026-12-12&turmaId=1').set('Authorization', auth)
    expect(periodo.body.map((p: { data: string; alunoNome: string }) => `${p.data} ${p.alunoNome}`)).toEqual([
      '2026-12-12 Bianca',
      '2026-12-12 Carlos',
      '2026-12-11 Ana',
    ])
    expect(periodo.body[0]).toMatchObject({ turmaId: 1, turmaNome: 'Adulto', horarioId: null, horarioInicio: null })
    const invertido = await request(t.app).get('/api/presencas?inicio=2026-12-12&fim=2026-12-11').set('Authorization', auth)
    expect(invertido.body.detail).toBe('Data final anterior à inicial.')
    const invalida = await request(t.app).get('/api/presencas?inicio=2026-02-30').set('Authorization', auth)
    expect(invalida.body.detail).toBe('Data inválida: 2026-02-30')
  })

  it('DELETE remove; inexistente → 404', async () => {
    await salvar({ data: '2026-12-12', turmaId: 1, itens: [{ alunoId: 1 }] })
    const id = (await t.db.presencas.findFirstOrThrow()).id
    expect((await request(t.app).delete(`/api/presencas/${id}`).set('Authorization', auth)).status).toBe(204)
    const r = await request(t.app).delete(`/api/presencas/${id}`).set('Authorization', auth)
    expect(r.body.detail).toBe(`Presença não encontrado(a): ${id}`)
  })
})

describe('POST /api/presencas/reconhecimento', () => {
  it('reconhece só alunos ativos com consentimento e marca quem já estava presente na turma', async () => {
    await salvar({ data: '2026-12-12', turmaId: 1, itens: [{ alunoId: 2 }] })
    const r = await request(t.app)
      .post('/api/presencas/reconhecimento')
      .set('Authorization', auth)
      .send({ turmaId: 1, rostos: [vetor(0.301), vetor(0.102), vetor(0.9), vetor(0.5)] })
    expect(r.body).toEqual({
      data: '2026-12-12',
      totalRostos: 4,
      alunosCadastradosComBiometria: 2,
      reconhecidos: [
        { indiceRosto: 0, alunoId: 2, alunoNome: 'Bianca', faixa: 'BRANCA', graus: 0, foto: 'mini-Bianca', distancia: 0.0113, confianca: 0.9774, jaEstavaPresente: true },
        { indiceRosto: 1, alunoId: 1, alunoNome: 'Carlos', faixa: 'BRANCA', graus: 0, foto: 'mini-Carlos', distancia: 0.0226, confianca: 0.9547, jaEstavaPresente: false },
      ],
      rostosNaoReconhecidos: [2, 3],
    })
  })

  it('exige pelo menos um rosto', async () => {
    const r = await request(t.app).post('/api/presencas/reconhecimento').set('Authorization', auth).send({ rostos: [] })
    expect(r.body.detail).toBe('rostos: não deve estar vazio')
  })
})
