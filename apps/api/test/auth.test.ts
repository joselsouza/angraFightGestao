import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { hashSenha } from '../src/lib/senha.js'
import { semearAdmin } from '../src/modules/usuario/routes.js'
import { ambienteDeTeste, loginEquipe, tokenAluno } from './helpers.js'

const t = ambienteDeTeste()
beforeEach(() => t.limpar())

async function criarUsuario(email: string, senha: string, extra: { ativo?: boolean; perfil?: string } = {}) {
  return t.db.usuarios.create({
    data: { nome: 'Fulano', email, senha_hash: await hashSenha(senha), perfil: extra.perfil ?? 'ADMIN', ativo: extra.ativo ?? true },
  })
}

describe('POST /api/auth/login', () => {
  it('login com e-mail sem diferenciar maiúsculas devolve token, expiração e perfil', async () => {
    await criarUsuario('ana@academia.com', 'segredo1', { perfil: 'INSTRUTOR' })
    const r = await request(t.app).post('/api/auth/login').send({ email: 'ANA@Academia.com', senha: 'segredo1' })
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ nome: 'Fulano', email: 'ana@academia.com', perfil: 'INSTRUTOR' })
    expect(r.body.expiraEm).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/)
    const claims = t.ctx.tokens.verificar(r.body.token)
    expect(claims).toMatchObject({ sub: 'ana@academia.com', scope: 'INSTRUTOR', nome: 'Fulano' })
    expect(typeof claims.uid).toBe('number')
  })

  it('senha errada ou usuário inativo → 401 "E-mail ou senha inválidos"', async () => {
    await criarUsuario('ana@academia.com', 'segredo1')
    await criarUsuario('inativo@academia.com', 'segredo1', { ativo: false })
    for (const corpo of [
      { email: 'ana@academia.com', senha: 'errada' },
      { email: 'inativo@academia.com', senha: 'segredo1' },
      { email: 'ninguem@academia.com', senha: 'segredo1' },
    ]) {
      const r = await request(t.app).post('/api/auth/login').send(corpo)
      expect(r.status).toBe(401)
      expect(r.body).toEqual({
        detail: 'E-mail ou senha inválidos',
        instance: '/api/auth/login',
        status: 401,
        title: 'Unauthorized',
      })
    }
  })

  it('validação no formato do Spring', async () => {
    const r = await request(t.app).post('/api/auth/login').send({ email: 'naoemail', senha: '' })
    expect(r.status).toBe(400)
    expect(r.body.detail.split('; ').sort()).toEqual([
      'email: deve ser um endereço de e-mail bem formado',
      'senha: não deve estar em branco',
    ])
  })

  it('senha criada pelo Java (BCrypt $2a$ do Spring) continua valendo no login', async () => {
    // hash de "admin123" gravado pelo AdminSeeder do back-end Java
    await t.db.usuarios.create({
      data: { nome: 'Admin', email: 'admin@teste.com', senha_hash: '$2a$10$HJ6WYr/jYvY73Jsc8foCy.hXCqHI3A.XAZDK9wRvFwSECCIM7vYia', perfil: 'ADMIN' },
    })
    const r = await request(t.app).post('/api/auth/login').send({ email: 'admin@teste.com', senha: 'admin123' })
    expect(r.status).toBe(200)
  })
})

describe('GET /api/auth/me', () => {
  it('devolve nome, e-mail (subject) e perfil (scope) do token', async () => {
    const auth = await loginEquipe(t, 'INSTRUTOR', 'prof@teste.com')
    const r = await request(t.app).get('/api/auth/me').set('Authorization', auth)
    expect(r.body).toEqual({ nome: 'Usuário INSTRUTOR', email: 'prof@teste.com', perfil: 'INSTRUTOR' })
  })
})

describe('segurança (regras do SecurityConfig)', () => {
  it('sem token → 401 com WWW-Authenticate Bearer e corpo vazio', async () => {
    const r = await request(t.app).get('/api/usuarios')
    expect(r.status).toBe(401)
    expect(r.headers['www-authenticate']).toMatch(/^Bearer resource_metadata=".*\/\.well-known\/oauth-protected-resource"$/)
    expect(r.text).toBe('')
  })

  it('token inválido → 401 até em rota pública', async () => {
    const r = await request(t.app).get('/api/health').set('Authorization', 'Bearer abc.def.ghi')
    expect(r.status).toBe(401)
    expect(r.headers['www-authenticate']).toMatch(/error="invalid_token"/)
  })

  it('/api/usuarios só para ADMIN; INSTRUTOR → 403 insufficient_scope', async () => {
    const instrutor = await loginEquipe(t, 'INSTRUTOR')
    const r = await request(t.app).get('/api/usuarios').set('Authorization', instrutor)
    expect(r.status).toBe(403)
    expect(r.headers['www-authenticate']).toMatch(/error="insufficient_scope"/)
  })

  it('token de aluno não acessa rotas da equipe; equipe não acessa /api/aluno/**', async () => {
    const aluno = tokenAluno(t, { id: 1, nome: 'Aluno' })
    expect((await request(t.app).get('/api/auth/me').set('Authorization', aluno)).status).toBe(403)
    const admin = await loginEquipe(t)
    expect((await request(t.app).get('/api/aluno/me').set('Authorization', admin)).status).toBe(403)
  })

  it('rota inexistente autenticada → 404 no formato padrão do Spring Boot', async () => {
    const r = await request(t.app).get('/api/nao-existe').set('Authorization', await loginEquipe(t))
    expect(r.status).toBe(404)
    expect(r.body).toMatchObject({ status: 404, error: 'Not Found', path: '/api/nao-existe' })
    expect(r.body.timestamp).toMatch(/-03:00$/)
  })

  it('método não suportado → 405 com Allow', async () => {
    const r = await request(t.app).delete('/api/usuarios/1').set('Authorization', await loginEquipe(t))
    expect(r.status).toBe(405)
    expect(r.headers.allow).toBe('PUT')
    expect(r.body).toMatchObject({ status: 405, error: 'Method Not Allowed', path: '/api/usuarios/1' })
  })
})

describe('AdminSeeder', () => {
  it('cria o admin só se não existir e só com APP_ADMIN_PASSWORD', async () => {
    await semearAdmin({ ...t.ctx, env: { ...t.ctx.env, APP_ADMIN_PASSWORD: undefined } })
    expect(await t.db.usuarios.count()).toBe(0)
    const env = { ...t.ctx.env, APP_ADMIN_PASSWORD: 'admin123', APP_ADMIN_EMAIL: 'Chefe@Academia.com' }
    await semearAdmin({ ...t.ctx, env })
    await semearAdmin({ ...t.ctx, env })
    const todos = await t.db.usuarios.findMany()
    expect(todos).toHaveLength(1)
    expect(todos[0]).toMatchObject({ email: 'chefe@academia.com', perfil: 'ADMIN' })
    expect(todos[0]!.senha_hash).toMatch(/^\$2a\$10\$/)
  })
})
