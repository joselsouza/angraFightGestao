import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { conferirSenha } from '../src/lib/senha.js'
import { ambienteDeTeste, loginEquipe } from './helpers.js'

const t = ambienteDeTeste()
let admin: string
beforeEach(async () => {
  await t.limpar()
  admin = await loginEquipe(t, 'ADMIN', 'admin@teste.com')
})

describe('/api/usuarios', () => {
  it('lista ordenado por nome (sem diferenciar maiúsculas)', async () => {
    for (const nome of ['bruno', 'Carla', 'ana']) {
      await t.db.usuarios.create({ data: { nome, email: `${nome}@t.com`, senha_hash: 'x', perfil: 'INSTRUTOR' } })
    }
    const r = await request(t.app).get('/api/usuarios').set('Authorization', admin)
    expect(r.body.map((u: { nome: string }) => u.nome)).toEqual(['ana', 'bruno', 'Carla', 'Usuário ADMIN'])
    expect(Object.keys(r.body[0]).sort()).toEqual(['ativo', 'criadoEm', 'email', 'id', 'nome', 'perfil'])
    expect(r.body[0].criadoEm).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?-03:00$/)
  })

  it('cria: e-mail minúsculo, nome sem espaços, INSTRUTOR por padrão, 201 e criadoEm nulo (como o Java)', async () => {
    const r = await request(t.app)
      .post('/api/usuarios')
      .set('Authorization', admin)
      .send({ nome: ' Ana ', email: 'Ana@X.com', senha: '123456' })
    expect(r.status).toBe(201)
    expect(r.body).toEqual({ id: 2, nome: 'Ana', email: 'ana@x.com', perfil: 'INSTRUTOR', ativo: true, criadoEm: null })
    const salvo = await t.db.usuarios.findUniqueOrThrow({ where: { id: 2n } })
    expect(await conferirSenha('123456', salvo.senha_hash)).toBe(true)
  })

  it('cria: e-mail repetido → 400; validações com as mensagens do Java', async () => {
    const dup = await request(t.app)
      .post('/api/usuarios')
      .set('Authorization', admin)
      .send({ nome: 'X', email: 'ADMIN@teste.com', senha: '123456' })
    expect(dup.status).toBe(400)
    expect(dup.body.detail).toBe('Já existe um usuário com o e-mail admin@teste.com.')

    const curta = await request(t.app)
      .post('/api/usuarios')
      .set('Authorization', admin)
      .send({ nome: 'X', email: 'x@x.com', senha: '123' })
    expect(curta.body.detail).toBe('senha: deve ter entre 6 e 72 caracteres')

    const perfil = await request(t.app)
      .post('/api/usuarios')
      .set('Authorization', admin)
      .send({ nome: 'X', email: 'x@x.com', senha: '123456', perfil: 'FOO' })
    expect(perfil.body.detail).toBe('perfil: deve corresponder a "ADMIN|INSTRUTOR"')
  })

  it('atualiza nome, perfil, ativo e senha', async () => {
    const u = await t.db.usuarios.create({ data: { nome: 'Bia', email: 'bia@t.com', senha_hash: 'x', perfil: 'INSTRUTOR' } })
    const r = await request(t.app)
      .put(`/api/usuarios/${u.id}`)
      .set('Authorization', admin)
      .send({ nome: ' Beatriz ', perfil: 'ADMIN', ativo: false, senha: 'novasenha' })
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ nome: 'Beatriz', perfil: 'ADMIN', ativo: false })
    expect(r.body.criadoEm).not.toBeNull()
    const salvo = await t.db.usuarios.findUniqueOrThrow({ where: { id: u.id } })
    expect(await conferirSenha('novasenha', salvo.senha_hash)).toBe(true)
  })

  it('não deixa desativar a si mesmo nem tirar o próprio ADMIN', async () => {
    const eu = await t.db.usuarios.findFirstOrThrow({ where: { email: 'admin@teste.com' } })
    const a = await request(t.app).put(`/api/usuarios/${eu.id}`).set('Authorization', admin).send({ nome: 'Eu', ativo: false })
    expect(a.body.detail).toBe('Você não pode desativar o seu próprio usuário.')
    const b = await request(t.app)
      .put(`/api/usuarios/${eu.id}`)
      .set('Authorization', admin)
      .send({ nome: 'Eu', perfil: 'INSTRUTOR' })
    expect(b.body.detail).toBe('Você não pode remover o seu próprio perfil de administrador.')
  })

  it('id inexistente → 404; id não numérico → 400; tipo errado → formato inválido', async () => {
    const r = await request(t.app).put('/api/usuarios/999').set('Authorization', admin).send({ nome: 'X' })
    expect(r.status).toBe(404)
    expect(r.body.detail).toBe('Usuário não encontrado(a): 999')
    const s = await request(t.app).put('/api/usuarios/abc').set('Authorization', admin).send({ nome: 'X' })
    expect(s.status).toBe(400)
    expect(s.body).toMatchObject({ status: 400, error: 'Bad Request', path: '/api/usuarios/abc' })
    const f = await request(t.app).put('/api/usuarios/1').set('Authorization', admin).send({ nome: 'X', ativo: 'talvez' })
    expect(f.body.detail).toBe('Dados enviados em formato inválido.')
  })
})
