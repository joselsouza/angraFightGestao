import { Router } from 'express'
import type { Contexto } from '../../contexto.js'
import { HttpErro } from '../../lib/erros.js'
import { quem } from '../../lib/http.js'
import { conferirSenha } from '../../lib/senha.js'
import { instant } from '../../lib/tempo.js'
import { lerCorpo, objeto, textoObrigatorio } from '../../lib/validacao.js'

const LoginRequest = objeto({
  email: textoObrigatorio({ email: true }),
  senha: textoObrigatorio(),
})

export function rotasAuth(ctx: Contexto): Router {
  const r = Router()

  r.post('/api/auth/login', async (req, res) => {
    const corpo = lerCorpo(LoginRequest, req.body)
    const u = await ctx.db.usuarios.findFirst({
      where: { email: { equals: corpo.email.trim(), mode: 'insensitive' } },
    })
    if (!u || !u.ativo || !(await conferirSenha(corpo.senha, u.senha_hash))) {
      throw new HttpErro(401, 'E-mail ou senha inválidos')
    }
    const token = ctx.tokens.gerarUsuario(u)
    res.json({
      token: token.valor,
      expiraEm: instant(token.expiraEm),
      nome: u.nome,
      email: u.email,
      perfil: u.perfil,
    })
  })

  r.get('/api/auth/me', (req, res) => {
    const c = quem(req)
    res.json({ nome: c.nome ?? null, email: c.sub, perfil: c.scope })
  })

  return r
}
