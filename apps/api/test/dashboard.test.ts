import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ambienteDeTeste, loginEquipe } from './helpers.js'

const t = ambienteDeTeste({ APP_FINANCEIRO_INICIO_COBRANCA: '2026-12' })
const d = (s: string) => new Date(s + 'T00:00:00Z')

beforeEach(async () => {
  await t.limpar()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-15T12:00:00Z'))
})
afterEach(() => vi.useRealTimers())

describe('/api/dashboard e keep-alive', () => {
  it('junta os indicadores do dia', async () => {
    const auth = await loginEquipe(t)
    const [ana, bia] = await Promise.all([
      t.db.alunos.create({ data: { nome: 'Ana', plano_id: 1n, data_inicio: d('2026-01-01'), faixa: 'AZUL', graus: 1, data_ultima_graduacao: d('2026-01-01'), graduacao_conferida: true } }),
      t.db.alunos.create({ data: { nome: 'Bia', plano_id: 2n, data_inicio: d('2026-01-01') } }),
    ])
    await t.db.alunos.create({ data: { nome: 'Caio', ativo: false, data_inicio: d('2026-01-01') } })
    await t.db.presencas.createMany({
      data: [
        { aluno_id: ana.id, data: d('2026-12-15'), origem: 'MANUAL' },
        { aluno_id: bia.id, data: d('2026-12-15'), origem: 'MANUAL' },
        { aluno_id: ana.id, data: d('2026-12-02'), origem: 'MANUAL' },
      ],
    })
    await t.db.mensalidades.create({ data: { aluno_id: ana.id, competencia: d('2026-12-01'), valor: 150, vencimento: d('2026-12-10') } })
    const r = await request(t.app).get('/api/dashboard').set('Authorization', auth)
    expect(r.body).toMatchObject({
      alunosAtivos: 2,
      bolsistas: 1,
      presencasHoje: 2,
      aptosGraduacao: 1,
      inadimplentes: 1,
      financeiroMes: { competencia: '2026-12', previsto: 150, atrasado: 150, qtdAtrasadas: 1, bolsistasAtivos: 1 },
    })
    expect(r.body.presencasUltimos14Dias).toHaveLength(14)
    expect(r.body.presencasUltimos14Dias.at(-1)).toEqual({ data: '2026-12-15', total: 2 })
    expect(r.body.presencasUltimos14Dias[0]).toEqual({ data: '2026-12-02', total: 1 })
  })

  it('keep-alive grava o ping e exige login da equipe', async () => {
    expect((await request(t.app).post('/api/keep-alive/ping')).status).toBe(401)
    const r = await request(t.app).post('/api/keep-alive/ping').set('Authorization', await loginEquipe(t))
    expect(r.body.pingedAt).toMatch(/^\d{4}-\d{2}-\d{2}T.+-03:00$/)
    expect((await t.db.keep_alive.findFirstOrThrow()).origem).toBe('manual')
  })
})
