import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { ambienteDeTeste, loginEquipe, tokenAluno } from './helpers.js'

const t = ambienteDeTeste()
beforeEach(() => t.limpar())

const TURMA = { nome: 'Adulto', horarios: [{ diaSemana: 1, inicio: '19:00', fim: '20:30' }] }

describe('segurança das turmas (port do TurmaSegurancaTest)', () => {
  it('aluno vê as turmas no portal', async () => {
    const r = await request(t.app).get('/api/aluno/turmas').set('Authorization', tokenAluno(t, { id: 7, nome: 'A' }))
    expect(r.status).toBe(200)
  })

  it('aluno não cadastra turma', async () => {
    const r = await request(t.app).post('/api/turmas').set('Authorization', tokenAluno(t, { id: 7, nome: 'A' })).send(TURMA)
    expect(r.status).toBe(403)
  })

  it('equipe cadastra turma', async () => {
    const r = await request(t.app).post('/api/turmas').set('Authorization', await loginEquipe(t, 'INSTRUTOR')).send(TURMA)
    expect(r.status).toBe(201)
  })
})

describe('/api/turmas', () => {
  it('cria com horários ordenados (dia, início), "HH:mm:ss" e campos vazios como null', async () => {
    const r = await request(t.app)
      .post('/api/turmas')
      .set('Authorization', await loginEquipe(t))
      .send({
        nome: ' Adulto ',
        professor: '  ',
        horarios: [
          { diaSemana: 3, inicio: '19:00', fim: '20:30' },
          { diaSemana: 1, inicio: '07:15:30', fim: '08:00' },
        ],
      })
    expect(r.body).toEqual({
      id: 1,
      nome: 'Adulto',
      professor: null,
      descricao: null,
      ativo: true,
      horarios: [
        { id: 1, diaSemana: 1, inicio: '07:15:30', fim: '08:00:00' },
        { id: 2, diaSemana: 3, inicio: '19:00:00', fim: '20:30:00' },
      ],
      presencas: 0,
    })
  })

  it('recusa término antes do início e horários sobrepostos', async () => {
    const auth = await loginEquipe(t)
    const a = await request(t.app)
      .post('/api/turmas')
      .set('Authorization', auth)
      .send({ nome: 'X', horarios: [{ diaSemana: 1, inicio: '19:00', fim: '18:00' }] })
    expect(a.body.detail).toBe('O horário de término precisa ser depois do início.')
    const b = await request(t.app)
      .post('/api/turmas')
      .set('Authorization', auth)
      .send({
        nome: 'X',
        horarios: [
          { diaSemana: 2, inicio: '19:00', fim: '20:00' },
          { diaSemana: 2, inicio: '19:30', fim: '21:00' },
        ],
      })
    expect(b.body.detail).toBe('Há horários sobrepostos no mesmo dia da semana.')
  })

  it('atualizar mantém o id dos horários informados e apaga os que saíram', async () => {
    const auth = await loginEquipe(t)
    await request(t.app)
      .post('/api/turmas')
      .set('Authorization', auth)
      .send({
        nome: 'Adulto',
        horarios: [
          { diaSemana: 1, inicio: '19:00', fim: '20:00' },
          { diaSemana: 3, inicio: '19:00', fim: '20:00' },
        ],
      })
    const r = await request(t.app)
      .put('/api/turmas/1')
      .set('Authorization', auth)
      .send({
        nome: 'Adulto',
        horarios: [
          { id: 2, diaSemana: 3, inicio: '19:00', fim: '21:00' },
          { diaSemana: 5, inicio: '18:00', fim: '19:00' },
        ],
      })
    expect(r.body.horarios).toEqual([
      { id: 2, diaSemana: 3, inicio: '19:00:00', fim: '21:00:00' },
      { id: 3, diaSemana: 5, inicio: '18:00:00', fim: '19:00:00' },
    ])
    expect(await t.db.turma_horarios.count()).toBe(2)
  })

  it('remover: com presenças só desativa; portal mostra só as ativas', async () => {
    const auth = await loginEquipe(t)
    const turma = await t.db.turmas.create({ data: { nome: 'Infantil' } })
    await t.db.turmas.create({ data: { nome: 'Adulto' } })
    const aluno = await t.db.alunos.create({ data: { nome: 'A' } })
    await t.db.presencas.create({ data: { aluno_id: aluno.id, data: new Date('2026-12-01'), origem: 'MANUAL', turma_id: turma.id } })
    expect((await request(t.app).delete(`/api/turmas/${turma.id}`).set('Authorization', auth)).status).toBe(204)
    const lista = await request(t.app).get('/api/turmas').set('Authorization', auth)
    expect(lista.body.map((x: { nome: string; ativo: boolean; presencas: number }) => [x.nome, x.ativo, x.presencas])).toEqual([
      ['Adulto', true, 0],
      ['Infantil', false, 1],
    ])
    const portal = await request(t.app).get('/api/aluno/turmas').set('Authorization', tokenAluno(t, aluno))
    expect(portal.body).toEqual([{ id: 2, nome: 'Adulto', professor: null, descricao: null, horarios: [] }])
  })
})
