import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { ambienteDeTeste, loginEquipe } from './helpers.js'

const t = ambienteDeTeste()
let auth: string
beforeEach(async () => {
  await t.limpar()
  auth = await loginEquipe(t, 'INSTRUTOR')
})

describe('/api/planos', () => {
  it('cria com faixas em ordem de graduação e sem repetir', async () => {
    const r = await request(t.app)
      .post('/api/planos')
      .set('Authorization', auth)
      .send({ nome: ' Faixa Azul ', tipo: 'MENSALIDADE', valor: 120.5, faixas: ['PRETA', 'AZUL', 'AZUL'] })
    expect(r.status).toBe(201)
    expect(r.body).toEqual({
      id: 3,
      nome: 'Faixa Azul',
      tipo: 'MENSALIDADE',
      valor: 120.5,
      descricao: null,
      ativo: true,
      alunosAtivos: 0,
      faixas: ['AZUL', 'PRETA'],
    })
  })

  it('bolsista sempre tem valor zero; valor negativo e tipo ausente são recusados', async () => {
    const b = await request(t.app).post('/api/planos').set('Authorization', auth).send({ nome: 'B', tipo: 'BOLSISTA', valor: 50 })
    expect(b.body.valor).toBe(0)
    const n = await request(t.app).post('/api/planos').set('Authorization', auth).send({ nome: 'C', tipo: 'MENSALIDADE', valor: -1 })
    expect(n.body.detail).toBe('valor: deve ser maior que ou igual a 0.00')
    const s = await request(t.app).post('/api/planos').set('Authorization', auth).set('Accept-Language', 'en').send({ nome: 'C' })
    expect(s.body.detail).toBe('tipo: must not be null')
  })

  it('lista ativos primeiro e depois por nome, com a contagem de alunos ativos', async () => {
    await t.db.planos.update({ where: { id: 1n }, data: { ativo: false } })
    await t.db.alunos.createMany({
      data: [
        { nome: 'A', plano_id: 2n },
        { nome: 'B', plano_id: 2n, ativo: false },
      ],
    })
    const r = await request(t.app).get('/api/planos').set('Authorization', auth)
    expect(r.body.map((p: { nome: string; alunosAtivos: number }) => [p.nome, p.alunosAtivos])).toEqual([
      ['Bolsista', 1],
      ['Mensal Adulto', 0],
    ])
  })

  it('atualizar troca as faixas; remover com alunos só desativa, sem alunos apaga', async () => {
    await t.db.plano_faixas.create({ data: { plano_id: 1n, faixa: 'BRANCA' } })
    const u = await request(t.app)
      .put('/api/planos/1')
      .set('Authorization', auth)
      .send({ nome: 'Mensal', tipo: 'MENSALIDADE', valor: 99, faixas: ['ROXA'] })
    expect(u.body).toMatchObject({ nome: 'Mensal', valor: 99, faixas: ['ROXA'] })
    await t.db.alunos.create({ data: { nome: 'A', plano_id: 1n } })
    expect((await request(t.app).delete('/api/planos/1').set('Authorization', auth)).status).toBe(204)
    expect((await t.db.planos.findUniqueOrThrow({ where: { id: 1n } })).ativo).toBe(false)
    expect((await request(t.app).delete('/api/planos/2').set('Authorization', auth)).status).toBe(204)
    expect(await t.db.planos.findUnique({ where: { id: 2n } })).toBeNull()
    expect((await request(t.app).delete('/api/planos/2').set('Authorization', auth)).body.detail).toBe(
      'Plano não encontrado(a): 2',
    )
  })
})
