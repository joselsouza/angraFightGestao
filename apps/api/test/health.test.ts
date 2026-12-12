import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { ambienteDeTeste, loginEquipe } from './helpers.js'

const t = ambienteDeTeste()
beforeEach(() => t.limpar())

describe('Sprint 0: fundação', () => {
  it('GET /api/health responde {"status":"UP"} sem autenticação', async () => {
    const r = await request(t.app).get('/api/health')
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ status: 'UP' })
  })

  it('banco de teste tem as 16 tabelas e os dados iniciais da V1', async () => {
    const linhas = await t.db.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = 'public'`
    expect(Number(linhas[0]!.n)).toBe(16)
    expect(await t.db.planos.count()).toBe(2)
    const preta = await t.db.regras_graduacao.findUnique({ where: { faixa: 'PRETA' } })
    expect(preta).toMatchObject({ presencas_minimas: 120, meses_minimos: 12, meses_minimos_grau: 12 })
  })

  it('JSON malformado → 400 ProblemDetail "Dados enviados em formato inválido."', async () => {
    const r = await request(t.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"quebrado":')
    expect(r.status).toBe(400)
    expect(r.headers['content-type']).toMatch(/application\/problem\+json/)
    expect(r.body).toEqual({
      title: 'Bad Request',
      status: 400,
      detail: 'Dados enviados em formato inválido.',
      instance: '/api/auth/login',
    })
  })

  it('origem fora de APP_CORS_ORIGINS → 403 "Invalid CORS request"', async () => {
    const r = await request(t.app).get('/api/health').set('Origin', 'https://site-estranho.com')
    expect(r.status).toBe(403)
    expect(r.text).toBe('Invalid CORS request')
  })

  it('preflight de origem permitida devolve os cabeçalhos CORS', async () => {
    const r = await request(t.app)
      .options('/api/health')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
    expect(r.status).toBe(200)
    expect(r.headers['access-control-allow-origin']).toBe('http://localhost:5173')
    expect(r.headers['access-control-max-age']).toBe('3600')
  })

  it('respostas JSON grandes saem compactadas (gzip) e as pequenas não', async () => {
    const auth = await loginEquipe(t)
    for (let i = 0; i < 12; i++) {
      await t.db.usuarios.create({ data: { nome: `Usuário ${i} ${'x'.repeat(60)}`, email: `u${i}@t.com`, senha_hash: 'x' } })
    }
    const grande = await request(t.app).get('/api/usuarios').set('Authorization', auth).set('Accept-Encoding', 'gzip')
    expect(grande.status).toBe(200)
    expect(grande.headers['content-encoding']).toBe('gzip')
    const pequena = await request(t.app).get('/api/health').set('Accept-Encoding', 'gzip')
    expect(pequena.headers['content-encoding']).toBeUndefined()
  })
})
