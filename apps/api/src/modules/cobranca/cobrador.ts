import { compararDatas, type LocalDate } from '../../lib/data.js'
import { NegocioException } from '../../lib/erros.js'
import { digitos } from '../../lib/texto.js'
import { FORMA_ASAAS, NaoExisteNoAsaas, statusDoAsaas, type AsaasClient, type ClienteReq, type Pagamento, type StatusCobranca } from './asaas.js'
import { dataAsaas, type AlunoPagador } from './pagador.js'

export interface Emitido {
  id: string | null
  link: string | null
}

export interface Situacao {
  id: string | null
  status: StatusCobranca
  dataPagamento: LocalDate | null
  valor: number | null
  billingType: string | null
  link: string | null
  excluido: boolean
}

/** Descrição da cobrança: quando o pagador é o responsável, cita o aluno. */
export function descricaoPara(aluno: Pick<AlunoPagador, 'nome' | 'responsavel'>, descricao: string): string {
  if (!aluno.responsavel || descricao.includes(aluno.nome)) return descricao
  const sufixo = ' - aluno(a): ' + aluno.nome
  return descricao.substring(0, Math.min(descricao.length, 255 - sufixo.length)) + sufixo
}

export function situacao(p: Pagamento): Situacao {
  const data = p.paymentDate ?? p.clientPaymentDate ?? null
  return {
    id: p.id ?? null,
    status: statusDoAsaas(p.status),
    dataPagamento: data === null ? null : dataAsaas(data),
    valor: p.value ?? null,
    billingType: p.billingType ?? null,
    link: p.invoiceUrl ?? null,
    excluido: p.deleted === true,
  }
}

const soDigitos = (t: string | null) => (t === null ? null : digitos(t))

/** Emite e consulta cobranças avulsas no Asaas para um aluno (AsaasCobrador do Java). */
export class AsaasCobrador {
  constructor(readonly asaas: AsaasClient) {}

  isConfigurado(): boolean {
    return this.asaas.isConfigurado()
  }

  async emitir(aluno: AlunoPagador, valor: number, vencimento: LocalDate, hoje: LocalDate, descricao: string, referencia: string): Promise<Emitido> {
    const cliente = await this.garantirCliente(aluno)
    const venc = compararDatas(vencimento, hoje) < 0 ? hoje : vencimento
    const p = await this.asaas.criarPagamento({
      customer: cliente,
      billingType: FORMA_ASAAS.INDEFINIDA,
      value: valor,
      dueDate: venc,
      description: descricaoPara(aluno, descricao),
      externalReference: referencia,
    })
    return { id: p.id ?? null, link: p.invoiceUrl ?? null }
  }

  excluir(pagamentoId: string): Promise<void> {
    return this.asaas.excluirPagamento(pagamentoId)
  }

  async consultar(pagamentoId: string): Promise<Situacao> {
    try {
      return situacao(await this.asaas.pagamento(pagamentoId))
    } catch (e) {
      if (!(e instanceof NaoExisteNoAsaas)) throw e
      return { id: pagamentoId, status: 'PENDENTE', dataPagamento: null, valor: null, billingType: null, link: null, excluido: true }
    }
  }

  async garantirCliente(a: AlunoPagador): Promise<string> {
    const r = a.responsavel
    if (!r) return this.garantirClienteAluno(a)
    const dados: ClienteReq = {
      name: r.nome,
      cpfCnpj: r.cpf,
      email: r.email,
      mobilePhone: soDigitos(r.telefone),
      externalReference: 'responsavel-' + r.id,
      notificationDisabled: true,
    }
    r.asaasCustomerId = await this.garantir(r.asaasCustomerId, dados)
    return r.asaasCustomerId
  }

  private async garantirClienteAluno(a: AlunoPagador): Promise<string> {
    const dados: ClienteReq = {
      name: a.nome,
      cpfCnpj: a.cpf,
      email: a.email,
      mobilePhone: soDigitos(a.telefone),
      externalReference: 'aluno-' + a.id,
      notificationDisabled: true,
    }
    if (a.asaasCustomerId === null && a.cpf === null) {
      throw new NegocioException(`Cadastre o CPF de ${a.nome}: o Asaas exige para emitir a cobrança.`)
    }
    a.asaasCustomerId = await this.garantir(a.asaasCustomerId, dados)
    return a.asaasCustomerId
  }

  private async garantir(clienteId: string | null, dados: ClienteReq): Promise<string> {
    if (clienteId === null) return (await this.asaas.criarCliente(dados)).id
    try {
      await this.asaas.atualizarCliente(clienteId, dados)
      return clienteId
    } catch (e) {
      if (!(e instanceof NaoExisteNoAsaas)) throw e
      return (await this.asaas.criarCliente(dados)).id
    }
  }
}
