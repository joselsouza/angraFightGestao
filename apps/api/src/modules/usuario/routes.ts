import { Router } from 'express'
import type { Contexto } from '../../contexto.js'
import type { usuarios } from '../../generated/prisma/client.js'
import { NaoEncontradoException, NegocioException } from '../../lib/erros.js'
import { idDoCaminho, quem } from '../../lib/http.js'
import { num } from '../../lib/json.js'
import { hashSenha } from '../../lib/senha.js'
import { offsetDateTime } from '../../lib/tempo.js'
import { compararIgnorandoCaixa } from '../../lib/texto.js'
import { booleano, lerCorpo, objeto, texto, textoObrigatorio } from '../../lib/validacao.js'

const PERFIS = 'ADMIN|INSTRUTOR'
const TAMANHO_SENHA = { min: 6, max: 72, msgTamanho: 'deve ter entre 6 e 72 caracteres' }

const NovoUsuario = objeto({
  nome: textoObrigatorio({ max: 120 }),
  email: textoObrigatorio({ email: true, max: 160 }),
  senha: textoObrigatorio(TAMANHO_SENHA),
  perfil: texto({ padrao: PERFIS }),
})

const AtualizarUsuario = objeto({
  nome: textoObrigatorio({ max: 120 }),
  perfil: texto({ padrao: PERFIS }),
  ativo: booleano(),
  senha: texto(TAMANHO_SENHA),
})

export function usuarioResponse(u: usuarios) {
  return {
    id: num(u.id),
    nome: u.nome,
    email: u.email,
    perfil: u.perfil,
    ativo: u.ativo,
    criadoEm: offsetDateTime(u.criado_em),
  }
}

export function rotasUsuarios(ctx: Contexto): Router {
  const r = Router()
  const { db } = ctx

  r.get('/api/usuarios', async (_req, res) => {
    const todos = await db.usuarios.findMany()
    todos.sort((a, b) => compararIgnorandoCaixa(a.nome, b.nome))
    res.json(todos.map(usuarioResponse))
  })

  r.post('/api/usuarios', async (req, res) => {
    const corpo = lerCorpo(NovoUsuario, req.body)
    const email = corpo.email.trim().toLowerCase()
    const existente = await db.usuarios.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } })
    if (existente) throw new NegocioException(`Já existe um usuário com o e-mail ${email}.`)
    const u = await db.usuarios.create({
      data: {
        nome: corpo.nome.trim(),
        email,
        senha_hash: await hashSenha(corpo.senha),
        perfil: corpo.perfil ?? 'INSTRUTOR',
      },
    })
    // O Java não relê a entidade depois do insert: criado_em (gerado pelo banco) volta nulo.
    res.status(201).json({ ...usuarioResponse(u), criadoEm: null })
  })

  r.put('/api/usuarios/:id', async (req, res) => {
    const id = idDoCaminho(req)
    const corpo = lerCorpo(AtualizarUsuario, req.body)
    const u = await db.usuarios.findUnique({ where: { id } })
    if (!u) throw new NaoEncontradoException('Usuário', id)
    const ehVoceMesmo = u.email.toLowerCase() === quem(req).sub.toLowerCase()
    if (ehVoceMesmo && corpo.ativo === false) {
      throw new NegocioException('Você não pode desativar o seu próprio usuário.')
    }
    if (ehVoceMesmo && corpo.perfil !== null && corpo.perfil !== 'ADMIN') {
      throw new NegocioException('Você não pode remover o seu próprio perfil de administrador.')
    }
    const dados: Partial<usuarios> = { nome: corpo.nome.trim() }
    if (corpo.perfil !== null) dados.perfil = corpo.perfil
    if (corpo.ativo !== null) dados.ativo = corpo.ativo
    if (corpo.senha !== null && corpo.senha.trim() !== '') dados.senha_hash = await hashSenha(corpo.senha)
    const atualizado = await db.usuarios.update({ where: { id }, data: dados })
    res.json(usuarioResponse(atualizado))
  })

  return r
}

/** AdminSeeder: cria o administrador na primeira subida, se ainda não existir. */
export async function semearAdmin(ctx: Contexto): Promise<void> {
  const { APP_ADMIN_EMAIL: email, APP_ADMIN_NOME: nome, APP_ADMIN_PASSWORD: senha } = ctx.env
  const existe = await ctx.db.usuarios.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } })
  if (existe) return
  if (!senha) {
    ctx.log.warn(`Administrador ${email} não existe e APP_ADMIN_PASSWORD não foi definida: nada foi criado.`)
    return
  }
  const u = await ctx.db.usuarios.create({
    data: { nome, email: email.toLowerCase(), senha_hash: await hashSenha(senha), perfil: 'ADMIN' },
  })
  ctx.log.info(`Usuário administrador criado: ${u.email}`)
}
