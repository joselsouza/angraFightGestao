import { Router, type Request } from 'express'
import type { Contexto } from '../../contexto.js'
import { HttpErro } from '../../lib/erros.js'
import { idDoCaminho, quem } from '../../lib/http.js'
import { lerCorpo, objeto, texto, textoObrigatorio } from '../../lib/validacao.js'
import { PortalAlunoService, type AtualizarPerfil, type TrocarSenha } from './service.js'

const LoginSchema = objeto({ cpf: textoObrigatorio(), senha: textoObrigatorio() })

const PerfilSchema = objeto({
  nome: textoObrigatorio({ max: 120 }),
  telefone: texto({ padrao: '^[0-9()+\\-\\s]{0,20}$', msgPadrao: 'telefone inválido' }),
  email: texto({ email: true, max: 160 }),
})

const SenhaSchema = objeto({
  senhaAtual: texto(),
  novaSenha: textoObrigatorio({ min: 6, max: 72, msgTamanho: 'deve ter entre 6 e 72 caracteres' }),
})

/** Claim "aid" do token de aluno (a segurança já exigiu o escopo ALUNO). */
export function alunoDoToken(req: Request): bigint {
  const aid = quem(req).aid
  if (typeof aid !== 'number') throw new HttpErro(500)
  return BigInt(aid)
}

export function rotasPortal(ctx: Contexto): Router {
  const r = Router()
  const service = new PortalAlunoService(ctx, ctx.tentativas)

  r.post('/api/aluno/auth/login', async (req, res) => {
    const corpo = lerCorpo(LoginSchema, req.body)
    res.json(await service.login(corpo.cpf, corpo.senha))
  })

  r.get('/api/aluno/me', async (req, res) => {
    res.json(await service.perfil(alunoDoToken(req)))
  })

  r.put('/api/aluno/me', async (req, res) => {
    const id = alunoDoToken(req)
    res.json(await service.atualizarPerfil(id, lerCorpo(PerfilSchema, req.body) as AtualizarPerfil))
  })

  r.put('/api/aluno/me/senha', async (req, res) => {
    const id = alunoDoToken(req)
    await service.trocarSenha(id, lerCorpo(SenhaSchema, req.body) as TrocarSenha)
    res.status(204).end()
  })

  r.get('/api/aluno/me/mensalidades', async (req, res) => {
    res.json(await service.mensalidades(alunoDoToken(req)))
  })
  r.get('/api/aluno/me/cobrancas', async (req, res) => {
    res.json(await service.cobrancas(alunoDoToken(req)))
  })
  r.get('/api/aluno/me/evolucao', async (req, res) => {
    res.json(await service.evolucao(alunoDoToken(req)))
  })
  r.get('/api/aluno/me/presencas', async (req, res) => {
    res.json(await service.presencas(alunoDoToken(req)))
  })
  r.get('/api/aluno/me/graduacoes', async (req, res) => {
    res.json(await service.graduacoes(alunoDoToken(req)))
  })

  // Acesso do aluno ao portal, visto pela equipe.
  r.get('/api/alunos/:id/acesso', async (req, res) => {
    res.json(await service.situacao(idDoCaminho(req)))
  })
  r.post('/api/alunos/:id/acesso/redefinir', async (req, res) => {
    res.json(await service.redefinirSenha(idDoCaminho(req)))
  })

  return r
}
