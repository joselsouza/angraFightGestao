import type { Logger } from 'pino'
import { NegocioException } from '../../lib/erros.js'

const PRODUCAO = 'https://api.asaas.com'

export interface ClienteReq {
  name: string
  cpfCnpj: string | null
  email: string | null
  mobilePhone: string | null
  externalReference: string
  notificationDisabled: boolean
}

export interface PagamentoReq {
  customer: string
  billingType: string
  value: number
  dueDate: string
  description: string
  externalReference: string
}

export interface AssinaturaReq {
  customer: string
  billingType: string
  value: number
  nextDueDate: string
  cycle: string
  description: string
  endDate: string | null
  externalReference: string
}

export interface Pagamento {
  id: string | null
  subscription?: string | null
  status?: string | null
  value?: number | null
  dueDate?: string | null
  invoiceUrl?: string | null
  paymentDate?: string | null
  clientPaymentDate?: string | null
  deleted?: boolean | null
  billingType?: string | null
  externalReference?: string | null
}

export interface Assinatura {
  id: string | null
  status?: string | null
  nextDueDate?: string | null
  deleted?: boolean | null
}

export interface Evento {
  id?: string | null
  event?: string | null
  payment?: Pagamento | null
}

/** Cobrança apagada no Asaas (HTTP 404). */
export class NaoExisteNoAsaas extends NegocioException {
  constructor() {
    super('Cobrança não encontrada no Asaas (pode ter sido excluída pelo painel).')
  }
}

class RespostaComErro extends Error {
  constructor(
    readonly status: number,
    readonly corpo: string,
  ) {
    super(`HTTP ${status}`)
  }
}

/** Sem campos nulos (@JsonInclude(NON_NULL)). */
function semNulos(o: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined))
}

/** Cliente HTTP da API v3 do Asaas (AsaasClient do Java). */
export class AsaasClient {
  readonly configurado: boolean
  readonly sandbox: boolean
  private readonly base: string
  private readonly chave: string

  constructor(
    apiKey: string | undefined,
    baseUrl: string | undefined,
    private readonly log?: Logger,
    private readonly timeoutMs = 30_000,
  ) {
    this.base = !baseUrl || baseUrl.trim() === '' ? 'https://api-sandbox.asaas.com/v3' : baseUrl.trim()
    this.configurado = !!apiKey && apiKey.trim() !== ''
    this.chave = this.configurado ? apiKey!.trim() : ''
    this.sandbox = !this.base.startsWith(PRODUCAO)
  }

  isConfigurado(): boolean {
    return this.configurado
  }

  criarCliente(req: ClienteReq): Promise<{ id: string }> {
    return this.chamar('POST', '/customers', req)
  }
  atualizarCliente(id: string, req: ClienteReq): Promise<{ id: string }> {
    return this.chamar('PUT', `/customers/${encodeURIComponent(id)}`, req)
  }
  criarPagamento(req: PagamentoReq): Promise<Pagamento> {
    return this.chamar('POST', '/payments', req)
  }
  pagamento(id: string): Promise<Pagamento> {
    return this.chamar('GET', `/payments/${encodeURIComponent(id)}`)
  }
  excluirPagamento(id: string): Promise<void> {
    return this.ignorando404(`/payments/${encodeURIComponent(id)}`)
  }
  criarAssinatura(req: AssinaturaReq): Promise<Assinatura> {
    return this.chamar('POST', '/subscriptions', req)
  }
  assinatura(id: string): Promise<Assinatura> {
    return this.chamar('GET', `/subscriptions/${encodeURIComponent(id)}`)
  }
  async pagamentosDaAssinatura(id: string): Promise<Pagamento[]> {
    const lista = await this.chamar<{ data?: Pagamento[] | null } | null>(
      'GET',
      `/subscriptions/${encodeURIComponent(id)}/payments?limit=100`,
    )
    return lista?.data ?? []
  }
  excluirAssinatura(id: string): Promise<void> {
    return this.ignorando404(`/subscriptions/${encodeURIComponent(id)}`)
  }

  private async ignorando404(caminho: string): Promise<void> {
    try {
      await this.chamar('DELETE', caminho)
    } catch (e) {
      if (!(e instanceof NaoExisteNoAsaas)) throw e
      this.log?.info('Registro já não existia no Asaas; seguindo com a exclusão local.')
    }
  }

  private async chamar<T>(metodo: string, caminho: string, corpo?: object): Promise<T> {
    if (!this.configurado) {
      throw new NegocioException('Integração com o Asaas não configurada (defina ASAAS_API_KEY no servidor).')
    }
    let r: Response
    let texto: string
    try {
      r = await fetch(this.base + caminho, {
        method: metodo,
        headers: {
          access_token: this.chave,
          'User-Agent': 'AngraFight-Gestao',
          Accept: 'application/json',
          ...(corpo ? { 'Content-Type': 'application/json' } : {}),
        },
        body: corpo ? JSON.stringify(semNulos(corpo)) : undefined,
        signal: AbortSignal.timeout(this.timeoutMs),
      })
      texto = await r.text()
      if (!r.ok) throw new RespostaComErro(r.status, texto)
    } catch (e) {
      if (e instanceof RespostaComErro) {
        if (e.status === 404) throw new NaoExisteNoAsaas()
        throw new NegocioException(this.mensagem(e))
      }
      this.log?.warn({ err: e }, 'Falha de comunicação com o Asaas')
      throw new NegocioException('Não foi possível falar com o Asaas agora. Tente novamente em instantes.')
    }
    return (texto ? JSON.parse(texto) : null) as T
  }

  private mensagem(e: RespostaComErro): string {
    if (e.status === 401) {
      return 'Asaas recusou a chave de API (verifique ASAAS_API_KEY e se é do ambiente certo: sandbox ou produção).'
    }
    try {
      const erro = JSON.parse(e.corpo) as { errors?: { description?: string | null }[] | null }
      if (erro?.errors?.length) {
        return 'Asaas: ' + erro.errors.map((i) => i.description).filter((d) => d !== null && d !== undefined).join(' ')
      }
    } catch {
      // corpo não é JSON
    }
    this.log?.warn(`Erro do Asaas ${e.status}: ${e.corpo}`)
    return `Asaas respondeu com erro ${e.status}.`
  }
}

export const STATUS_PAGOS = new Set(['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'DUNNING_RECEIVED'])
const VENCIDOS = new Set(['OVERDUE', 'DUNNING_REQUESTED'])
const ESTORNADOS = new Set([
  'REFUNDED',
  'REFUND_REQUESTED',
  'REFUND_IN_PROGRESS',
  'CHARGEBACK_REQUESTED',
  'CHARGEBACK_DISPUTE',
  'AWAITING_CHARGEBACK_REVERSAL',
])

export type StatusCobranca = 'PENDENTE' | 'VENCIDA' | 'PAGA' | 'ESTORNADA' | 'ENCERRADA'

export function statusDoAsaas(s: string | null | undefined): StatusCobranca {
  if (!s) return 'PENDENTE'
  if (STATUS_PAGOS.has(s)) return 'PAGA'
  if (VENCIDOS.has(s)) return 'VENCIDA'
  if (ESTORNADOS.has(s)) return 'ESTORNADA'
  return 'PENDENTE'
}

export function emAberto(s: StatusCobranca): boolean {
  return s === 'PENDENTE' || s === 'VENCIDA'
}

export const FORMA_ASAAS = { INDEFINIDA: 'UNDEFINED', PIX: 'PIX', CARTAO: 'CREDIT_CARD', BOLETO: 'BOLETO' } as const
export const CICLO_ASAAS = { MENSAL: 'MONTHLY', TRIMESTRAL: 'QUARTERLY', SEMESTRAL: 'SEMIANNUALLY', ANUAL: 'YEARLY' } as const
