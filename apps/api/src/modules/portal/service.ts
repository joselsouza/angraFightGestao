import { timingSafeEqual } from 'node:crypto'
import type { Contexto } from '../../contexto.js'
import type { Db } from '../../db.js'
import { compararDatas, dataDoBanco, dataParaBanco, diaDaSemana, primeiroDiaDoMes, somarDias, ultimoDiaDoMes, type LocalDate } from '../../lib/data.js'
import { HttpErro, NaoEncontradoException, NegocioException } from '../../lib/erros.js'
import { num } from '../../lib/json.js'
import { conferirSenha, hashSenha } from '../../lib/senha.js'
import { digitos } from '../../lib/texto.js'
import { hoje, instant, offsetDateTime } from '../../lib/tempo.js'
import { horaDoBanco } from '../turma/service.js'
import type { TentativasLogin } from './tentativas.js'

const LOGIN_INVALIDO = 'CPF ou senha inválidos.'

export interface AtualizarPerfil {
  nome: string
  telefone: string | null
  email: string | null
}

export interface TrocarSenha {
  senhaAtual: string | null
  novaSenha: string
}

type Acesso = { aluno_id: bigint; senha_hash: string | null; senha_alterada_em: Date | null; ultimo_login: Date | null }

function mesmoTexto(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')]
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Portal do aluno (PortalAlunoService do Java). */
export class PortalAlunoService {
  private readonly db: Db
  private readonly senhaPadrao: string
  private hashFalso: Promise<string> | null = null

  constructor(
    private readonly ctx: Contexto,
    private readonly tentativas: TentativasLogin,
  ) {
    this.db = ctx.db
    const s = ctx.env.APP_ALUNO_SENHA_PADRAO
    this.senhaPadrao = !s || s.trim() === '' ? '123456' : s
  }

  private acesso(alunoId: bigint): Promise<Acesso | null> {
    return this.db.aluno_acessos.findUnique({ where: { aluno_id: alunoId } })
  }

  private async senhaConfere(acesso: Acesso | null, senha: string): Promise<boolean> {
    if (!acesso || acesso.senha_hash === null) return mesmoTexto(senha, this.senhaPadrao)
    return conferirSenha(senha, acesso.senha_hash)
  }

  async login(cpfInformado: string, senha: string) {
    const cpf = digitos(cpfInformado)
    if (cpf.length !== 11 && cpf.length !== 14) throw new HttpErro(401, LOGIN_INVALIDO)
    this.tentativas.verificar(cpf)

    const ativos = await this.db.alunos.findMany({ where: { cpf, ativo: true } })
    if (ativos.length > 1) throw new NegocioException('Há mais de um cadastro com este CPF. Procure a recepção da academia.')
    const aluno = ativos[0] ?? null
    const acesso = aluno ? await this.acesso(aluno.id) : null
    if (!aluno) {
      // mesmo custo de um bcrypt, para não revelar se o CPF existe
      this.hashFalso ??= hashSenha('portal-aluno-hash-falso')
      await conferirSenha(senha, await this.hashFalso)
    }
    if (!aluno || !(await this.senhaConfere(acesso, senha))) {
      this.tentativas.falhou(cpf)
      throw new HttpErro(401, LOGIN_INVALIDO)
    }

    this.tentativas.limpar(cpf)
    await this.db.aluno_acessos.upsert({
      where: { aluno_id: aluno.id },
      update: { ultimo_login: new Date() },
      create: { aluno_id: aluno.id, ultimo_login: new Date() },
    })
    const token = this.ctx.tokens.gerarAluno(aluno)
    return {
      token: token.valor,
      expiraEm: instant(token.expiraEm),
      nome: aluno.nome,
      perfil: 'ALUNO',
      senhaPadrao: !acesso || acesso.senha_hash === null,
    }
  }

  /** Aluno do token; desativado ou apagado perde o acesso (401). */
  private async aluno(alunoId: bigint) {
    const a = await this.db.alunos.findUnique({ where: { id: alunoId }, include: { planos: true } })
    if (!a || !a.ativo) throw new HttpErro(401, 'Acesso encerrado. Procure a academia.')
    return a
  }

  private async usaSenhaPadrao(alunoId: bigint): Promise<boolean> {
    const a = await this.acesso(alunoId)
    return !a || a.senha_hash === null
  }

  private async exigirSenhaPropria(alunoId: bigint): Promise<void> {
    if (await this.usaSenhaPadrao(alunoId)) throw new HttpErro(403, 'Crie a sua senha antes de continuar.')
  }

  private meuPerfil(a: Awaited<ReturnType<PortalAlunoService['aluno']>>, senhaPadrao: boolean) {
    return {
      nome: a.nome,
      cpf: a.cpf,
      telefone: a.telefone,
      email: a.email,
      faixa: a.faixa,
      graus: a.graus,
      planoNome: a.planos ? a.planos.nome : null,
      senhaPadrao,
    }
  }

  async perfil(alunoId: bigint) {
    return this.meuPerfil(await this.aluno(alunoId), await this.usaSenhaPadrao(alunoId))
  }

  async atualizarPerfil(alunoId: bigint, req: AtualizarPerfil) {
    await this.aluno(alunoId)
    await this.exigirSenhaPropria(alunoId)
    const tel = digitos(req.telefone)
    const a = await this.db.alunos.update({
      where: { id: alunoId },
      data: {
        nome: req.nome.trim(),
        telefone: tel === '' ? null : tel,
        email: req.email === null || req.email.trim() === '' ? null : req.email.trim().toLowerCase(),
      },
      include: { planos: true },
    })
    return this.meuPerfil(a, await this.usaSenhaPadrao(alunoId))
  }

  async trocarSenha(alunoId: bigint, req: TrocarSenha): Promise<void> {
    await this.aluno(alunoId)
    const acesso = await this.acesso(alunoId)
    const padrao = !acesso || acesso.senha_hash === null
    if (!padrao && (req.senhaAtual === null || !(await this.senhaConfere(acesso, req.senhaAtual)))) {
      throw new NegocioException('A senha atual não confere.')
    }
    if (req.novaSenha === this.senhaPadrao) throw new NegocioException('Escolha uma senha diferente da senha padrão.')
    const dados = { senha_hash: await hashSenha(req.novaSenha), senha_alterada_em: new Date() }
    await this.db.aluno_acessos.upsert({ where: { aluno_id: alunoId }, update: dados, create: { aluno_id: alunoId, ...dados } })
  }

  async mensalidades(alunoId: bigint) {
    await this.aluno(alunoId)
    await this.exigirSenhaPropria(alunoId)
    const dia = hoje()
    const lista = await this.db.mensalidades.findMany({
      where: { aluno_id: alunoId, status: { not: 'CANCELADO' } },
      orderBy: [{ competencia: 'desc' }, { id: 'desc' }],
    })
    return lista.map((m) => {
      const vencimento = dataDoBanco(m.vencimento)
      return {
        id: num(m.id),
        competencia: dataDoBanco(m.competencia),
        valor: Number(m.valor),
        vencimento,
        status: m.status,
        atrasada: m.status === 'PENDENTE' && compararDatas(vencimento, dia) < 0,
        dataPagamento: dataDoBanco(m.data_pagamento),
        formaPagamento: m.forma_pagamento,
        link: m.status === 'PENDENTE' ? m.link_pagamento : null,
      }
    })
  }

  async cobrancas(alunoId: bigint) {
    await this.aluno(alunoId)
    await this.exigirSenhaPropria(alunoId)
    const dia = hoje()
    const lista = await this.db.cobrancas.findMany({
      where: { aluno_id: alunoId, status: { notIn: ['ESTORNADA', 'ENCERRADA'] } },
      orderBy: [{ vencimento: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
    })
    return lista.map((c) => {
      const vencimento = dataDoBanco(c.vencimento)
      const status = c.status === 'PENDENTE' && vencimento !== null && compararDatas(vencimento, dia) < 0 ? 'VENCIDA' : c.status
      const aberta = status === 'PENDENTE' || status === 'VENCIDA'
      return {
        id: num(c.id),
        tipo: c.tipo,
        ciclo: c.ciclo,
        descricao: c.descricao,
        valor: Number(c.valor),
        vencimento,
        status,
        dataPagamento: dataDoBanco(c.data_pagamento),
        link: aberta ? c.link_pagamento : null,
      }
    })
  }

  private async diasDeTreinoEntre(alunoId: bigint, inicio: LocalDate, fim: LocalDate): Promise<number> {
    const r = await this.db.presencas.findMany({
      where: { aluno_id: alunoId, data: { gte: dataParaBanco(inicio), lte: dataParaBanco(fim) } },
      distinct: ['data'],
      select: { data: true },
    })
    return r.length
  }

  async evolucao(alunoId: bigint) {
    await this.aluno(alunoId)
    await this.exigirSenhaPropria(alunoId)
    const dia = hoje()
    const semanaInicio = somarDias(dia, 1 - diaDaSemana(dia))
    const semanaFim = somarDias(semanaInicio, 6)
    const mesInicio = primeiroDiaDoMes(dia)
    const mesFim = ultimoDiaDoMes(dia)
    return {
      semanaInicio,
      semanaFim,
      aulasNaSemana: await this.diasDeTreinoEntre(alunoId, semanaInicio, semanaFim),
      mesInicio,
      mesFim,
      aulasNoMes: await this.diasDeTreinoEntre(alunoId, mesInicio, mesFim),
    }
  }

  async presencas(alunoId: bigint) {
    await this.aluno(alunoId)
    await this.exigirSenhaPropria(alunoId)
    const lista = await this.db.presencas.findMany({
      where: { aluno_id: alunoId },
      include: { turmas: true, turma_horarios: true },
      orderBy: [{ data: 'desc' }, { id: 'desc' }],
    })
    return lista.map((p) => ({
      data: dataDoBanco(p.data),
      turma: p.turmas ? p.turmas.nome : null,
      horario: p.turma_horarios ? horaDoBanco(p.turma_horarios.inicio) : null,
      origem: p.origem,
    }))
  }

  async graduacoes(alunoId: bigint) {
    await this.aluno(alunoId)
    await this.exigirSenhaPropria(alunoId)
    const lista = await this.db.graduacoes.findMany({ where: { aluno_id: alunoId }, orderBy: [{ data: 'desc' }, { id: 'desc' }] })
    return lista.map((g) => ({
      data: dataDoBanco(g.data),
      faixaAnterior: g.faixa_anterior,
      grausAnterior: g.graus_anterior,
      faixaNova: g.faixa_nova,
      grausNova: g.graus_nova,
      presencasNoPeriodo: g.presencas_no_periodo,
    }))
  }

  async situacao(alunoId: bigint) {
    const a = await this.db.alunos.findUnique({ where: { id: alunoId }, select: { id: true } })
    if (!a) throw new NaoEncontradoException('Aluno', alunoId)
    const x = await this.acesso(alunoId)
    return x
      ? { senhaPadrao: x.senha_hash === null, senhaAlteradaEm: offsetDateTime(x.senha_alterada_em), ultimoLogin: offsetDateTime(x.ultimo_login) }
      : { senhaPadrao: true, senhaAlteradaEm: null, ultimoLogin: null }
  }

  async redefinirSenha(alunoId: bigint) {
    const a = await this.db.alunos.findUnique({ where: { id: alunoId }, select: { id: true } })
    if (!a) throw new NaoEncontradoException('Aluno', alunoId)
    await this.db.aluno_acessos.updateMany({ where: { aluno_id: alunoId }, data: { senha_hash: null, senha_alterada_em: null } })
    return this.situacao(alunoId)
  }
}
