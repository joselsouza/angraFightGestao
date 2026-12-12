import { Prisma } from '../../generated/prisma/client.js'
import type { Contexto } from '../../contexto.js'
import type { Db } from '../../db.js'
import { compararDatas, dataDoBanco, dataParaBanco, de, diasNoMes, inicioDoAnoMes, somarMeses, type AnoMes, type LocalDate } from '../../lib/data.js'
import { NaoEncontradoException, NegocioException } from '../../lib/erros.js'
import { num } from '../../lib/json.js'
import { hoje, inicioDoDia } from '../../lib/tempo.js'
import { nomeAcademia } from '../../env.js'
import { cpfOuNull } from '../aluno/documentos.js'
import { AsaasCobrador, type Situacao } from '../cobranca/cobrador.js'
import { cpfDoPagador, pagadorDe, salvarPagador, type AlunoPagador, type Responsavel } from '../cobranca/pagador.js'

export const STATUS_MENSALIDADE = ['PENDENTE', 'PAGO', 'CANCELADO'] as const
export type StatusMensalidade = (typeof STATUS_MENSALIDADE)[number]
export const FORMAS_PAGAMENTO = ['PIX', 'DINHEIRO', 'CARTAO', 'TRANSFERENCIA', 'BOLETO'] as const
export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number]

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function mesPorExtenso(d: LocalDate | AnoMes): string {
  const [a, m] = d.split('-')
  return `${MESES[Number(m) - 1]}/${a}`
}

export interface PagamentoRequest {
  formaPagamento: FormaPagamento
  dataPagamento: LocalDate | null
  valor: number | null
  observacao: string | null
}

export interface Mensalidade {
  id: bigint
  aluno: AlunoPagador
  competencia: LocalDate
  valor: number
  vencimento: LocalDate
  status: StatusMensalidade
  dataPagamento: LocalDate | null
  formaPagamento: FormaPagamento | null
  observacao: string | null
  asaasPagamentoId: string | null
  link: string | null
  original: Record<string, unknown>
}

const CAMPOS = ['valor', 'status', 'dataPagamento', 'formaPagamento', 'observacao', 'asaasPagamentoId', 'link'] as const

const INCLUIR = { alunos: { include: { responsaveis: true } } } as const
type Linha = Prisma.mensalidadesGetPayload<{ include: typeof INCLUIR }>

export class Identidades {
  private alunos = new Map<string, AlunoPagador>()
  private responsaveis = new Map<string, Responsavel>()

  aluno(linha: Parameters<typeof pagadorDe>[0]): AlunoPagador {
    const k = String(linha.id)
    let a = this.alunos.get(k)
    if (!a) {
      a = pagadorDe(linha)
      if (a.responsavel) {
        const rk = String(a.responsavel.id)
        const r = this.responsaveis.get(rk)
        if (r) a.responsavel = r
        else this.responsaveis.set(rk, a.responsavel)
      }
      this.alunos.set(k, a)
    }
    return a
  }
}

function retrato(m: Mensalidade): Record<string, unknown> {
  return Object.fromEntries(CAMPOS.map((c) => [c, m[c]]))
}

function mensalidadeDe(l: Linha, ids: Identidades): Mensalidade {
  const m: Mensalidade = {
    id: l.id,
    aluno: ids.aluno(l.alunos),
    competencia: dataDoBanco(l.competencia),
    valor: Number(l.valor),
    vencimento: dataDoBanco(l.vencimento),
    status: l.status as StatusMensalidade,
    dataPagamento: dataDoBanco(l.data_pagamento),
    formaPagamento: l.forma_pagamento as FormaPagamento | null,
    observacao: l.observacao,
    asaasPagamentoId: l.asaas_pagamento_id,
    link: l.link_pagamento,
    original: {},
  }
  m.original = retrato(m)
  return m
}

export function atrasada(m: Pick<Mensalidade, 'status' | 'vencimento'>, dia: LocalDate): boolean {
  return m.status === 'PENDENTE' && compararDatas(m.vencimento, dia) < 0
}

export function mensalidadeResponse(m: Mensalidade, dia: LocalDate) {
  const r = m.aluno.responsavel
  return {
    id: num(m.id),
    alunoId: num(m.aluno.id),
    alunoNome: m.aluno.nome,
    alunoTelefone: m.aluno.telefone,
    competencia: m.competencia,
    valor: m.valor,
    vencimento: m.vencimento,
    status: m.status,
    atrasada: atrasada(m, dia),
    dataPagamento: m.dataPagamento,
    formaPagamento: m.formaPagamento,
    observacao: m.observacao,
    link: m.link,
    alunoComCpf: cpfDoPagador(m.aluno) !== null,
    responsavelNome: r ? r.nome : null,
    responsavelTelefone: r ? r.telefone : null,
  }
}
export type MensalidadeResponse = ReturnType<typeof mensalidadeResponse>

export interface LinksResponse {
  gerados: number
  semCpf: number
  falhas: string[]
}

const formaDoAsaas = (billingType: string | null): FormaPagamento => {
  switch (billingType) {
    case 'CREDIT_CARD':
    case 'DEBIT_CARD':
      return 'CARTAO'
    case 'BOLETO':
      return 'BOLETO'
    case 'TRANSFER':
    case 'DEPOSIT':
      return 'TRANSFERENCIA'
    default:
      return 'PIX'
  }
}

function somar(lista: Mensalidade[]): number {
  return Number(lista.reduce((t, m) => t.plus(m.valor), new Prisma.Decimal(0)))
}

export class FinanceiroService {
  private readonly db: Db
  private readonly cobrador: AsaasCobrador
  private readonly diaVencimento: number
  private readonly academia: string
  private readonly inicioCobranca: AnoMes | null

  constructor(private readonly ctx: Contexto) {
    this.db = ctx.db
    this.cobrador = new AsaasCobrador(ctx.asaas)
    this.diaVencimento = ctx.env.APP_FINANCEIRO_DIA_VENCIMENTO
    this.academia = nomeAcademia(ctx.env)
    const inicio = ctx.env.APP_FINANCEIRO_INICIO_COBRANCA.trim()
    this.inicioCobranca = inicio === '' ? null : (inicio as AnoMes)
  }

  hoje(): LocalDate {
    return hoje()
  }

  cobravel(competencia: AnoMes): boolean {
    return this.inicioCobranca === null || competencia >= this.inicioCobranca
  }

  private async carregar(where: Prisma.mensalidadesWhereInput, orderBy: Prisma.mensalidadesOrderByWithRelationInput[]) {
    const ids = new Identidades()
    const linhas = await this.db.mensalidades.findMany({ where, include: INCLUIR, orderBy })
    return linhas.map((l) => mensalidadeDe(l, ids))
  }

  private porCompetencia(competencia: AnoMes) {
    return this.carregar({ competencia: dataParaBanco(`${competencia}-01`) }, [{ alunos: { nome: 'asc' } }, { id: 'asc' }])
  }

  private async buscar(id: bigint): Promise<Mensalidade> {
    const l = await this.db.mensalidades.findUnique({ where: { id }, include: INCLUIR })
    if (!l) throw new NaoEncontradoException('Mensalidade', id)
    return mensalidadeDe(l, new Identidades())
  }

  async salvar(m: Mensalidade): Promise<void> {
    const atual = retrato(m)
    const mudou = CAMPOS.some((c) => atual[c] !== m.original[c])
    if (mudou) {
      await this.db.mensalidades.update({
        where: { id: m.id },
        data: {
          valor: m.valor,
          status: m.status,
          data_pagamento: dataParaBanco(m.dataPagamento),
          forma_pagamento: m.formaPagamento,
          observacao: m.observacao,
          asaas_pagamento_id: m.asaasPagamentoId,
          link_pagamento: m.link,
        },
      })
      m.original = atual
    }
  }

  async listar(competencia: AnoMes, status: StatusMensalidade | undefined, atrasadas: boolean | undefined) {
    const dia = this.hoje()
    return (await this.porCompetencia(competencia))
      .filter((m) => status === undefined || m.status === status)
      .filter((m) => atrasadas === undefined || atrasada(m, dia) === atrasadas)
      .map((m) => mensalidadeResponse(m, dia))
  }

  async inadimplentes() {
    const dia = this.hoje()
    const lista = await this.carregar({ status: 'PENDENTE', vencimento: { lt: dataParaBanco(dia) } }, [
      { vencimento: 'asc' },
      { alunos: { nome: 'asc' } },
      { id: 'asc' },
    ])
    return lista.map((m) => mensalidadeResponse(m, dia))
  }

  async contarAlunosInadimplentes(): Promise<number> {
    const r = await this.db.mensalidades.findMany({
      where: { status: 'PENDENTE', vencimento: { lt: dataParaBanco(this.hoje()) } },
      distinct: ['aluno_id'],
      select: { aluno_id: true },
    })
    return r.length
  }

  async doAluno(alunoId: bigint) {
    const dia = this.hoje()
    return (await this.carregar({ aluno_id: alunoId }, [{ competencia: 'desc' }, { id: 'desc' }])).map((m) =>
      mensalidadeResponse(m, dia),
    )
  }

  async gerar(competencia: AnoMes) {
    if (!this.cobravel(competencia)) {
      throw new NegocioException(`As mensalidades começam a ser cobradas em ${mesPorExtenso(this.inicioCobranca!)}.`)
    }
    const primeiroDia = `${competencia}-01`
    const [ano, mes] = competencia.split('-').map(Number) as [number, number]
    const vencimento = de(ano, mes, Math.min(this.diaVencimento, diasNoMes(ano, mes)))
    let criadas = 0
    let existentes = 0
    let bolsistas = 0
    const ids = new Identidades()
    const novas: Mensalidade[] = []
    const ativos = await this.db.alunos.findMany({
      where: { ativo: true },
      include: { planos: true, responsaveis: true },
      orderBy: [{ nome: 'asc' }, { id: 'asc' }],
    })
    for (const a of ativos) {
      if (!a.planos) continue
      if (a.planos.tipo === 'BOLSISTA') {
        bolsistas++
        continue
      }
      const existe = await this.db.mensalidades.findFirst({
        where: { aluno_id: a.id, competencia: dataParaBanco(primeiroDia) },
        select: { id: true },
      })
      if (existe) {
        existentes++
        continue
      }
      const l = await this.db.mensalidades.create({
        data: { aluno_id: a.id, competencia: dataParaBanco(primeiroDia), valor: a.planos.valor, vencimento: dataParaBanco(vencimento) },
        include: INCLUIR,
      })
      novas.push(mensalidadeDe({ ...l, alunos: a }, ids))
      criadas++
    }
    const links = this.cobrador.isConfigurado() ? await this.emitirLinks(novas) : { gerados: 0, semCpf: 0, falhas: [] }
    for (const m of novas) {
      await this.ctx.avisos.novaMensalidade(Number(m.id), Number(m.aluno.id), 'Mensalidade de ' + mesPorExtenso(m.competencia), m.valor, m.vencimento)
    }
    return { competencia, criadas, jaExistentes: existentes, bolsistasIsentos: bolsistas, links }
  }

  async gerarLink(id: bigint, cpf: string | null) {
    const m = await this.buscar(id)
    if (m.status !== 'PENDENTE') throw new NegocioException('Só mensalidades pendentes podem ter link de pagamento.')
    if (cpf !== null && cpf.trim() !== '') m.aluno.cpf = cpfOuNull(cpf)
    if (m.link === null) await this.emitir(m)
    await salvarPagador(this.db, m.aluno)
    await this.salvar(m)
    return mensalidadeResponse(m, this.hoje())
  }

  async gerarLinks(competencia: AnoMes): Promise<LinksResponse> {
    const semLink = (await this.porCompetencia(competencia)).filter((m) => m.status === 'PENDENTE' && m.link === null)
    return this.emitirLinks(semLink)
  }

  async sincronizarAsaas() {
    let verificadas = 0
    let pagas = 0
    const falhas: string[] = []
    const lista = await this.carregar({ status: 'PENDENTE', asaas_pagamento_id: { not: null } }, [{ id: 'asc' }])
    for (const m of lista) {
      try {
        await this.aplicar(m, await this.cobrador.consultar(m.asaasPagamentoId!))
        await this.salvar(m)
        verificadas++
        if (m.status === 'PAGO') pagas++
      } catch (e) {
        if (!(e instanceof NegocioException)) throw e
        falhas.push(`${m.aluno.nome}: ${e.message}`)
      }
    }
    return { verificadas, pagas, falhas }
  }

  async aoReceberPagamentoAsaas(pagamentoId: string, s: Situacao): Promise<boolean> {
    const l = await this.db.mensalidades.findUnique({ where: { asaas_pagamento_id: pagamentoId }, include: INCLUIR })
    if (!l) return false
    const m = mensalidadeDe(l, new Identidades())
    await this.aplicar(m, s)
    await this.salvar(m)
    return true
  }

  private async emitirLinks(lista: Mensalidade[]): Promise<LinksResponse> {
    let gerados = 0
    let semCpf = 0
    const falhas: string[] = []
    for (const m of lista) {
      if (cpfDoPagador(m.aluno) === null) {
        semCpf++
        continue
      }
      try {
        await this.emitir(m)
        await this.salvar(m)
        gerados++
      } catch (e) {
        if (!(e instanceof NegocioException)) throw e
        this.ctx.log.warn(`Link do Asaas não gerado para a mensalidade ${m.id}: ${e.message}`)
        falhas.push(`${m.aluno.nome}: ${e.message}`)
      } finally {
        await salvarPagador(this.db, m.aluno)
      }
    }
    return { gerados, semCpf, falhas }
  }

  private async emitir(m: Mensalidade): Promise<void> {
    const descricao = `Mensalidade ${this.academia} - ${mesPorExtenso(m.competencia)}`
    const e = await this.cobrador.emitir(m.aluno, m.valor, m.vencimento, this.hoje(), descricao, 'mensalidade-' + m.id)
    m.asaasPagamentoId = e.id
    m.link = e.link
  }

  private async descartarLink(m: Mensalidade): Promise<void> {
    if (m.asaasPagamentoId !== null) await this.cobrador.excluir(m.asaasPagamentoId)
    m.asaasPagamentoId = null
    m.link = null
  }

  private async aplicar(m: Mensalidade, s: Situacao): Promise<void> {
    if (s.excluido) {
      if (m.status === 'PENDENTE') {
        m.asaasPagamentoId = null
        m.link = null
      }
      return
    }
    if (s.status === 'PAGA') {
      if (m.status !== 'PAGO') {
        m.status = 'PAGO'
        m.formaPagamento = formaDoAsaas(s.billingType)
        m.dataPagamento = s.dataPagamento ?? this.hoje()
        if (s.valor !== null) m.valor = s.valor
        m.observacao = 'Recebido pelo Asaas'
        const chave = m.asaasPagamentoId ?? 'mensalidade-' + m.id
        await this.ctx.avisos.pagamentoConfirmado(chave, m.aluno.nome, m.valor, 'Mensalidade de ' + mesPorExtenso(m.competencia), '/financeiro/mensalidades')
      }
    } else if (s.status === 'ESTORNADA') {
      if (m.status === 'PAGO') {
        m.status = 'PENDENTE'
        m.dataPagamento = null
        m.formaPagamento = null
        m.observacao = 'Pagamento estornado no Asaas'
      }
      m.asaasPagamentoId = null
      m.link = null
    } else if (s.link !== null) {
      m.link = s.link
    }
  }

  async pagar(id: bigint, req: PagamentoRequest) {
    const m = await this.buscar(id)
    if (m.status === 'CANCELADO') throw new NegocioException('Mensalidade cancelada não pode ser paga.')
    if (m.status === 'PENDENTE') await this.descartarLink(m)
    m.status = 'PAGO'
    m.formaPagamento = req.formaPagamento
    m.dataPagamento = req.dataPagamento ?? this.hoje()
    if (req.valor !== null) m.valor = req.valor
    m.observacao = req.observacao
    await this.salvar(m)
    return mensalidadeResponse(m, this.hoje())
  }

  async estornar(id: bigint) {
    const m = await this.buscar(id)
    m.status = 'PENDENTE'
    m.dataPagamento = null
    m.formaPagamento = null
    m.asaasPagamentoId = null
    m.link = null
    await this.salvar(m)
    return mensalidadeResponse(m, this.hoje())
  }

  async excluirCriadasNoMes(mes: AnoMes, simular: boolean) {
    const primeiro = inicioDoAnoMes(mes)
    const linhas = await this.db.mensalidades.findMany({
      where: { criado_em: { gte: inicioDoDia(primeiro), lt: inicioDoDia(somarMeses(primeiro, 1)) } },
      include: { alunos: { select: { nome: true } } },
      orderBy: { id: 'asc' },
    })
    let excluidas = 0
    let pagasMantidas = 0
    let valor = new Prisma.Decimal(0)
    const falhas: string[] = []
    for (const m of linhas) {
      if (m.status === 'PAGO') {
        pagasMantidas++
        continue
      }
      try {
        if (!simular) {
          if (m.asaas_pagamento_id !== null) await this.cobrador.excluir(m.asaas_pagamento_id)
          await this.db.mensalidades.delete({ where: { id: m.id } })
        }
        excluidas++
        valor = valor.plus(m.valor)
      } catch (e) {
        const motivo = e instanceof Error ? e.message : String(e)
        this.ctx.log.warn(`Falha ao excluir a mensalidade ${m.id} em lote: ${motivo}`)
        falhas.push(`${m.alunos.nome}: ${motivo}`)
      }
    }
    return { mes, simulacao: simular, excluidas, valor: Number(valor), pagasMantidas, falhas }
  }

  async cancelar(id: bigint) {
    const m = await this.buscar(id)
    if (m.status === 'PAGO') throw new NegocioException('Estorne o pagamento antes de cancelar.')
    await this.descartarLink(m)
    m.status = 'CANCELADO'
    await this.salvar(m)
    return mensalidadeResponse(m, this.hoje())
  }

  async resumo(competencia: AnoMes) {
    const dia = this.hoje()
    const lista = (await this.porCompetencia(competencia)).filter((m) => m.status !== 'CANCELADO')
    const pagas = lista.filter((m) => m.status === 'PAGO')
    const pendentes = lista.filter((m) => m.status === 'PENDENTE')
    const atrasadas = pendentes.filter((m) => atrasada(m, dia))
    const bolsistasAtivos = await this.db.alunos.count({ where: { ativo: true, planos: { tipo: 'BOLSISTA' } } })
    return {
      competencia,
      previsto: somar(lista),
      recebido: somar(pagas),
      pendente: somar(pendentes),
      atrasado: somar(atrasadas),
      qtdPagas: pagas.length,
      qtdPendentes: pendentes.length,
      qtdAtrasadas: atrasadas.length,
      bolsistasAtivos,
    }
  }
}

