import type { Contexto } from '../../contexto.js'
import type { Db } from '../../db.js'
import { Prisma } from '../../generated/prisma/client.js'
import { compararDatas, dataDoBanco, dataParaBanco, diasEntre, inicioDoAnoMes, somarDias, somarMeses, type AnoMes, type LocalDate } from '../../lib/data.js'
import { NaoEncontradoException, NegocioException } from '../../lib/erros.js'
import { num } from '../../lib/json.js'
import { hoje, inicioDoDia, offsetDateTime } from '../../lib/tempo.js'
import { nomeAcademia } from '../../env.js'
import { cpfOuNull } from '../aluno/documentos.js'
import { Identidades } from '../financeiro/service.js'
import {
  CICLO_ASAAS,
  emAberto,
  FORMA_ASAAS,
  statusDoAsaas,
  type Assinatura,
  type AsaasClient,
  type Evento,
  type Pagamento,
  type StatusCobranca,
} from './asaas.js'
import { AsaasCobrador, descricaoPara } from './cobrador.js'
import { dataAsaas, salvarPagador, type AlunoPagador } from './pagador.js'

export const TIPOS_COBRANCA = ['UNICA', 'RECORRENTE'] as const
export type TipoCobranca = (typeof TIPOS_COBRANCA)[number]
export const FORMAS_COBRANCA = ['INDEFINIDA', 'PIX', 'CARTAO', 'BOLETO'] as const
export type FormaCobranca = (typeof FORMAS_COBRANCA)[number]
export const CICLOS_COBRANCA = ['MENSAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL'] as const
export type CicloCobranca = (typeof CICLOS_COBRANCA)[number]

const DIAS_AVISO_PAGAMENTO = 3

export interface CobrancaRequest {
  alunoId: number
  tipo: TipoCobranca
  forma: FormaCobranca
  ciclo: CicloCobranca | null
  valor: number
  vencimento: LocalDate
  dataFim: LocalDate | null
  descricao: string | null
  cpf: string | null
  email: string | null
}

export interface Cobranca {
  id: bigint | null
  aluno: AlunoPagador
  tipo: TipoCobranca
  forma: FormaCobranca
  ciclo: CicloCobranca | null
  descricao: string | null
  valor: number
  asaasId: string | null
  asaasPagamentoId: string | null
  vencimento: LocalDate | null
  proximoVencimento: LocalDate | null
  dataFim: LocalDate | null
  status: StatusCobranca
  link: string | null
  dataPagamento: LocalDate | null
  atualizadoEm: Date | null
  criadoEm: Date | null
}

const INCLUIR = { alunos: { include: { responsaveis: true } } } as const
type Linha = Prisma.cobrancasGetPayload<{ include: typeof INCLUIR }>

function cobrancaDe(l: Linha, ids = new Identidades()): Cobranca {
  return {
    id: l.id,
    aluno: ids.aluno(l.alunos),
    tipo: l.tipo as TipoCobranca,
    forma: l.forma as FormaCobranca,
    ciclo: l.ciclo as CicloCobranca | null,
    descricao: l.descricao,
    valor: Number(l.valor),
    asaasId: l.asaas_id,
    asaasPagamentoId: l.asaas_pagamento_id,
    vencimento: dataDoBanco(l.vencimento),
    proximoVencimento: dataDoBanco(l.proximo_vencimento),
    dataFim: dataDoBanco(l.data_fim),
    status: l.status as StatusCobranca,
    link: l.link_pagamento,
    dataPagamento: dataDoBanco(l.data_pagamento),
    atualizadoEm: l.atualizado_em,
    criadoEm: l.criado_em,
  }
}

function colunas(c: Cobranca) {
  return {
    tipo: c.tipo,
    forma: c.forma,
    ciclo: c.ciclo,
    descricao: c.descricao,
    valor: c.valor,
    asaas_id: c.asaasId!,
    asaas_pagamento_id: c.asaasPagamentoId,
    vencimento: dataParaBanco(c.vencimento),
    proximo_vencimento: dataParaBanco(c.proximoVencimento),
    data_fim: dataParaBanco(c.dataFim),
    status: c.status,
    link_pagamento: c.link,
    data_pagamento: dataParaBanco(c.dataPagamento),
    atualizado_em: c.atualizadoEm ?? new Date(),
  }
}

export function cobrancaResponse(c: Cobranca, dia: LocalDate) {
  const dias = c.vencimento === null ? null : diasEntre(dia, c.vencimento)
  const status: StatusCobranca = c.status === 'PENDENTE' && dias !== null && dias < 0 ? 'VENCIDA' : c.status
  const r = c.aluno.responsavel
  return {
    id: c.id === null ? null : num(c.id),
    alunoId: num(c.aluno.id),
    alunoNome: c.aluno.nome,
    alunoTelefone: c.aluno.telefone,
    tipo: c.tipo,
    forma: c.forma,
    ciclo: c.ciclo,
    descricao: c.descricao,
    valor: c.valor,
    vencimento: c.vencimento,
    proximoVencimento: c.proximoVencimento,
    dataFim: c.dataFim,
    status,
    diasParaVencer: dias,
    link: c.link,
    dataPagamento: c.dataPagamento,
    atualizadoEm: offsetDateTime(c.atualizadoEm),
    responsavelNome: r ? r.nome : null,
    responsavelTelefone: r ? r.telefone : null,
    criadoEm: offsetDateTime(c.criadoEm),
  }
}

function descricaoCurta(c: Cobranca): string {
  const d = c.descricao ?? ''
  const i = d.indexOf(' - aluno(a): ')
  return i > 0 ? d.substring(0, i) : d
}

export class CobrancaService {
  private readonly db: Db
  private readonly asaas: AsaasClient
  private readonly cobrador: AsaasCobrador
  private readonly webhookConfigurado: boolean
  private readonly academia: string

  constructor(private readonly ctx: Contexto) {
    this.db = ctx.db
    this.asaas = ctx.asaas
    this.cobrador = new AsaasCobrador(ctx.asaas)
    this.webhookConfigurado = !!ctx.env.ASAAS_WEBHOOK_TOKEN && ctx.env.ASAAS_WEBHOOK_TOKEN.trim() !== ''
    this.academia = nomeAcademia(ctx.env)
  }

  config() {
    return { configurado: this.asaas.configurado, sandbox: this.asaas.sandbox, webhook: this.webhookConfigurado }
  }

  async listar() {
    const dia = hoje()
    const ids = new Identidades()
    const linhas = await this.db.cobrancas.findMany({
      include: INCLUIR,
      orderBy: [{ vencimento: { sort: 'asc', nulls: 'last' } }, { alunos: { nome: 'asc' } }, { id: 'asc' }],
    })
    return linhas.map((l) => cobrancaResponse(cobrancaDe(l, ids), dia))
  }

  async criar(req: CobrancaRequest) {
    const dia = hoje()
    if (compararDatas(req.vencimento, dia) < 0) throw new NegocioException('O vencimento não pode ser anterior a hoje.')
    if (req.tipo === 'RECORRENTE' && req.ciclo === null) throw new NegocioException('Informe a periodicidade da cobrança recorrente.')
    if (req.dataFim !== null && compararDatas(req.dataFim, req.vencimento) <= 0) {
      throw new NegocioException('A data de término deve ser depois do primeiro vencimento.')
    }
    const l = await this.db.alunos.findUnique({ where: { id: BigInt(req.alunoId) }, include: { responsaveis: true } })
    if (!l) throw new NaoEncontradoException('Aluno', req.alunoId)
    const aluno = new Identidades().aluno(l)
    if (req.cpf !== null && req.cpf.trim() !== '') aluno.cpf = cpfOuNull(req.cpf)
    if (req.email !== null && req.email.trim() !== '') aluno.email = req.email.trim().toLowerCase()
    const cliente = await this.cobrador.garantirCliente(aluno)

    let descricao =
      req.descricao === null || req.descricao.trim() === ''
        ? req.tipo === 'RECORRENTE'
          ? 'Mensalidade ' + this.academia
          : this.academia
        : req.descricao.trim()
    descricao = descricaoPara(aluno, descricao)
    const c: Cobranca = {
      id: null,
      aluno,
      tipo: req.tipo,
      forma: req.forma,
      ciclo: null,
      descricao,
      valor: req.valor,
      asaasId: null,
      asaasPagamentoId: null,
      vencimento: req.vencimento,
      proximoVencimento: null,
      dataFim: null,
      status: 'PENDENTE',
      link: null,
      dataPagamento: null,
      atualizadoEm: null,
      criadoEm: null,
    }
    const ref = 'aluno-' + aluno.id
    if (req.tipo === 'UNICA') {
      const p = await this.asaas.criarPagamento({
        customer: cliente,
        billingType: FORMA_ASAAS[req.forma],
        value: req.valor,
        dueDate: req.vencimento,
        description: descricao,
        externalReference: ref,
      })
      c.asaasId = p.id ?? null
      await this.aplicarPagamento(c, p)
    } else {
      c.ciclo = req.ciclo
      c.dataFim = req.dataFim
      const s = await this.asaas.criarAssinatura({
        customer: cliente,
        billingType: FORMA_ASAAS[req.forma],
        value: req.valor,
        nextDueDate: req.vencimento,
        cycle: CICLO_ASAAS[req.ciclo!],
        description: descricao,
        endDate: req.dataFim,
        externalReference: ref,
      })
      c.asaasId = s.id ?? null
      try {
        await this.atualizarRecorrente(c, s)
      } catch (e) {
        if (!(e instanceof NegocioException)) throw e
        this.ctx.log.warn(`Assinatura ${s.id} criada, mas a 1ª parcela ainda não pôde ser lida: ${e.message}`)
      }
    }
    c.atualizadoEm = new Date()
    await salvarPagador(this.db, aluno)
    const salva = await this.db.cobrancas.create({ data: { aluno_id: aluno.id, ...colunas(c) } })
    c.id = salva.id
    c.criadoEm = salva.criado_em
    if (emAberto(c.status)) {
      await this.ctx.avisos.novaCobranca(c.asaasPagamentoId ?? c.asaasId, Number(aluno.id), descricaoCurta(c), c.valor, c.vencimento)
    }
    return cobrancaResponse(c, dia)
  }

  private async buscar(id: bigint): Promise<Cobranca> {
    const l = await this.db.cobrancas.findUnique({ where: { id }, include: INCLUIR })
    if (!l) throw new NaoEncontradoException('Cobrança', id)
    return cobrancaDe(l)
  }

  private async salvar(c: Cobranca): Promise<void> {
    await this.db.cobrancas.update({ where: { id: c.id! }, data: colunas(c) })
  }

  async excluir(id: bigint): Promise<void> {
    const c = await this.buscar(id)
    if (c.tipo === 'UNICA') {
      if (c.status === 'PAGA') {
        throw new NegocioException('Cobrança já paga não pode ser excluída. Faça o estorno pelo painel do Asaas.')
      }
      await this.asaas.excluirPagamento(c.asaasId!)
    } else {
      await this.asaas.excluirAssinatura(c.asaasId!)
    }
    await this.db.cobrancas.delete({ where: { id } })
  }

  async excluirCriadasNoMes(mes: AnoMes) {
    const primeiro = inicioDoAnoMes(mes)
    const linhas = await this.db.cobrancas.findMany({
      where: { criado_em: { gte: inicioDoDia(primeiro), lt: inicioDoDia(somarMeses(primeiro, 1)) } },
      include: { alunos: { select: { nome: true } } },
      orderBy: { id: 'asc' },
    })
    let excluidas = 0
    const mantidas: string[] = []
    const falhas: string[] = []
    for (const c of linhas) {
      const nome = c.alunos.nome
      if (c.tipo === 'UNICA' && c.status === 'PAGA') {
        mantidas.push(`${nome}: já paga (estorno só pelo painel do Asaas)`)
        continue
      }
      try {
        await this.excluir(c.id)
        excluidas++
      } catch (e) {
        const motivo = e instanceof Error ? e.message : String(e)
        this.ctx.log.warn(`Falha ao excluir a cobrança ${c.id} em lote: ${motivo}`)
        falhas.push(`${nome}: ${motivo}`)
      }
    }
    return { excluidas, mantidas, falhas }
  }

  async sincronizarUma(id: bigint) {
    const c = await this.buscar(id)
    await this.sincronizar(c)
    await this.salvar(c)
    return cobrancaResponse(c, hoje())
  }

  async sincronizarTodas() {
    let ok = 0
    const falhas: string[] = []
    const ids = new Identidades()
    const lista = (
      await this.db.cobrancas.findMany({
        where: { status: { notIn: ['ENCERRADA', 'ESTORNADA'] }, NOT: { tipo: 'UNICA', status: 'PAGA' } },
        include: INCLUIR,
        orderBy: { id: 'asc' },
      })
    ).map((l) => cobrancaDe(l, ids))
    for (const c of lista) {
      try {
        await this.sincronizar(c)
        ok++
      } catch (e) {
        if (!(e instanceof NegocioException)) throw e
        falhas.push(`${c.aluno.nome}: ${e.message}`)
      }
      await this.salvar(c)
    }
    return { atualizadas: ok, falhas }
  }

  async aoReceberEvento(evento: Evento): Promise<void> {
    const p = evento.payment
    if (!p) return
    const chave = p.subscription ?? p.id
    const l = chave ? await this.db.cobrancas.findUnique({ where: { asaas_id: chave }, include: INCLUIR }) : null
    if (!l) {
      this.ctx.log.debug(`Evento ${evento.event} do Asaas sem cobrança correspondente (${p.id})`)
      return
    }
    const c = cobrancaDe(l)
    if (c.tipo === 'UNICA') {
      if (evento.event === 'PAYMENT_DELETED') {
        await this.db.cobrancas.delete({ where: { id: c.id! } })
        return
      }
      await this.aplicarPagamento(c, p)
      c.atualizadoEm = new Date()
    } else {
      await this.sincronizar(c)
    }
    await this.salvar(c)
  }

  private async sincronizar(c: Cobranca): Promise<void> {
    if (c.tipo === 'UNICA') {
      await this.aplicarPagamento(c, await this.asaas.pagamento(c.asaasId!))
    } else {
      const parcelaAntes = c.asaasPagamentoId
      await this.atualizarRecorrente(c, await this.asaas.assinatura(c.asaasId!))
      if (parcelaAntes !== null && c.asaasPagamentoId !== null && c.asaasPagamentoId !== parcelaAntes && emAberto(c.status)) {
        await this.ctx.avisos.novaCobranca(c.asaasPagamentoId, Number(c.aluno.id), descricaoCurta(c), c.valor, c.vencimento)
      }
    }
    c.atualizadoEm = new Date()
  }

  private async avisarSePago(c: Cobranca, p: Pagamento | null): Promise<void> {
    if (!p || !p.id || statusDoAsaas(p.status) !== 'PAGA') return
    const pago = dataAsaas(p.paymentDate ?? p.clientPaymentDate)
    if (pago !== null && compararDatas(pago, somarDias(hoje(), -DIAS_AVISO_PAGAMENTO)) < 0) return
    await this.ctx.avisos.pagamentoConfirmado(p.id, c.aluno.nome, p.value ?? c.valor, descricaoCurta(c), '/financeiro/cobrancas')
  }

  private async atualizarRecorrente(c: Cobranca, s: Assinatura): Promise<void> {
    c.proximoVencimento = dataAsaas(s.nextDueDate)
    const parcelas = (await this.asaas.pagamentosDaAssinatura(c.asaasId!))
      .filter((p) => p.deleted !== true && p.dueDate)
      .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : a.dueDate! > b.dueDate! ? 1 : 0))
    const aberta = parcelas.find((p) => emAberto(statusDoAsaas(p.status)))
    const atual = aberta ?? parcelas.at(-1)
    for (const p of parcelas) await this.avisarSePago(c, p)
    if (atual) await this.aplicarPagamento(c, atual)
    const ativa = s.status === 'ACTIVE' && s.deleted !== true
    if (!ativa && !aberta) c.status = 'ENCERRADA'
  }

  private async aplicarPagamento(c: Cobranca, p: Pagamento): Promise<void> {
    if (c.tipo === 'UNICA') await this.avisarSePago(c, p)
    c.asaasPagamentoId = p.id ?? null
    if (p.value !== null && p.value !== undefined) c.valor = p.value
    c.vencimento = dataAsaas(p.dueDate)
    c.link = p.invoiceUrl ?? null
    c.status = statusDoAsaas(p.status)
    const pago = dataAsaas(p.paymentDate ?? p.clientPaymentDate)
    c.dataPagamento = c.status === 'PAGA' ? pago : null
  }
}
