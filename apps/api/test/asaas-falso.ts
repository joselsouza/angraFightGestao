import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

/**
 * Asaas falso, determinístico e local (nada sai da máquina). Guarda clientes, pagamentos e
 * assinaturas em memória e registra cada requisição recebida, para comparar o que o Java e o
 * Node enviam. Rotas de controle em /__falso/* simulam ações do pagador no painel.
 */
export interface Requisicao {
  metodo: string
  caminho: string
  corpo: unknown
  chave: string | undefined
}

type Obj = Record<string, unknown>

const DIA_PAGAMENTO = /^\d{4}-\d{2}-\d{2}$/

function somarMeses(iso: string, n: number): string {
  const [a, m, d] = iso.split('-').map(Number) as [number, number, number]
  const total = a * 12 + (m - 1) + n
  const ano = Math.floor(total / 12)
  const mes = (total % 12) + 1
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  return `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`
}

const MESES_CICLO: Record<string, number> = { MONTHLY: 1, QUARTERLY: 3, SEMIANNUALLY: 6, YEARLY: 12 }

export class AsaasFalso {
  requisicoes: Requisicao[] = []
  private clientes = new Map<string, Obj>()
  private pagamentos = new Map<string, Obj>()
  private assinaturas = new Map<string, Obj>()
  private seq = { cus: 0, pay: 0, sub: 0 }
  private servidor: Server | null = null
  /** Força uma resposta de erro na próxima chamada a um caminho (ex.: "POST /payments"). */
  falhas = new Map<string, { status: number; corpo: unknown }>()

  zerar(): void {
    this.requisicoes = []
    this.clientes.clear()
    this.pagamentos.clear()
    this.assinaturas.clear()
    this.falhas.clear()
    this.seq = { cus: 0, pay: 0, sub: 0 }
  }

  async iniciar(porta = 0): Promise<string> {
    this.servidor = createServer((req, res) => {
      void this.atender(req).then(({ status, corpo }) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(corpo === undefined ? '' : JSON.stringify(corpo))
      })
    })
    await new Promise<void>((ok) => this.servidor!.listen(porta, '127.0.0.1', ok))
    return `http://127.0.0.1:${(this.servidor.address() as AddressInfo).port}`
  }

  async parar(): Promise<void> {
    await new Promise<void>((ok) => (this.servidor ? this.servidor.close(() => ok()) : ok()))
  }

  pagamento(id: string): Obj | undefined {
    return this.pagamentos.get(id)
  }

  private novoPagamento(dados: Obj): Obj {
    const id = `pay_${++this.seq.pay}`
    const p: Obj = {
      object: 'payment',
      id,
      subscription: dados.subscription ?? null,
      customer: dados.customer,
      status: 'PENDING',
      value: dados.value,
      dueDate: dados.dueDate,
      billingType: dados.billingType,
      description: dados.description ?? null,
      externalReference: dados.externalReference ?? null,
      invoiceUrl: `https://asaas.falso/i/${id}`,
      paymentDate: null,
      clientPaymentDate: null,
      deleted: false,
    }
    this.pagamentos.set(id, p)
    return p
  }

  private async atender(req: IncomingMessage): Promise<{ status: number; corpo?: unknown }> {
    let texto = ''
    for await (const parte of req) texto += String(parte)
    const corpo: Obj = texto ? (JSON.parse(texto) as Obj) : {}
    const url = new URL(req.url ?? '/', 'http://x')
    const caminho = url.pathname.replace(/^\/v3/, '')
    const metodo = req.method ?? 'GET'

    if (caminho.startsWith('/__falso/')) return this.controle(metodo, caminho, corpo)

    this.requisicoes.push({
      metodo,
      caminho: caminho + url.search,
      corpo: texto ? corpo : null,
      chave: req.headers['access_token'] as string | undefined,
    })
    const falha = this.falhas.get(`${metodo} ${caminho}`)
    if (falha) {
      this.falhas.delete(`${metodo} ${caminho}`)
      return falha
    }
    if (req.headers['access_token'] !== 'chave-falsa') return { status: 401 }

    const [, recurso, id, sub] = caminho.split('/')
    if (recurso === 'customers') {
      if (metodo === 'POST') {
        if (!corpo.cpfCnpj) {
          return { status: 400, corpo: { errors: [{ code: 'invalid_cpfCnpj', description: 'O CPF/CNPJ informado é inválido.' }] } }
        }
        const c = { id: `cus_${++this.seq.cus}`, ...corpo }
        this.clientes.set(c.id, c)
        return { status: 200, corpo: c }
      }
      if (metodo === 'PUT' && id) {
        const c = this.clientes.get(id)
        if (!c) return { status: 404, corpo: {} }
        Object.assign(c, corpo)
        return { status: 200, corpo: c }
      }
    }
    if (recurso === 'payments') {
      if (metodo === 'POST' && !id) {
        if (Number(corpo.value) >= 9999) {
          return { status: 400, corpo: { errors: [{ code: 'invalid_value', description: 'Valor acima do limite.' }] } }
        }
        return { status: 200, corpo: this.novoPagamento(corpo) }
      }
      const p = id ? this.pagamentos.get(id) : undefined
      if (!p || p.deleted) return { status: 404, corpo: {} }
      if (metodo === 'GET') return { status: 200, corpo: p }
      if (metodo === 'DELETE') {
        p.deleted = true
        return { status: 200, corpo: { deleted: true, id } }
      }
    }
    if (recurso === 'subscriptions') {
      if (metodo === 'POST' && !id) {
        const s: Obj = { object: 'subscription', id: `sub_${++this.seq.sub}`, ...corpo, status: 'ACTIVE', deleted: false }
        this.assinaturas.set(s.id as string, s)
        this.novoPagamento({ ...corpo, dueDate: corpo.nextDueDate, subscription: s.id })
        return { status: 200, corpo: s }
      }
      const s = id ? this.assinaturas.get(id) : undefined
      if (!s || s.deleted) return { status: 404, corpo: {} }
      if (metodo === 'GET' && sub === 'payments') {
        const data = [...this.pagamentos.values()].filter((p) => p.subscription === id && !p.deleted)
        return { status: 200, corpo: { object: 'list', hasMore: false, totalCount: data.length, data } }
      }
      if (metodo === 'GET') return { status: 200, corpo: s }
      if (metodo === 'DELETE') {
        s.deleted = true
        return { status: 200, corpo: { deleted: true, id } }
      }
    }
    return { status: 404, corpo: {} }
  }

  /** Ações de controle: pagar, vencer, estornar e gerar a próxima parcela de uma assinatura. */
  private controle(metodo: string, caminho: string, corpo: Obj): { status: number; corpo?: unknown } {
    const [, , acao, id] = caminho.split('/')
    if (metodo !== 'POST' || !acao || !id) return { status: 404 }
    if (acao === 'proxima') {
      const s = this.assinaturas.get(id)
      if (!s) return { status: 404 }
      const anterior = s.nextDueDate as string
      s.nextDueDate = somarMeses(anterior, MESES_CICLO[s.cycle as string] ?? 1)
      return { status: 200, corpo: this.novoPagamento({ ...s, dueDate: s.nextDueDate, subscription: s.id }) }
    }
    if (acao === 'encerrar') {
      const s = this.assinaturas.get(id)
      if (!s) return { status: 404 }
      s.status = 'INACTIVE'
      return { status: 200, corpo: s }
    }
    const p = this.pagamentos.get(id)
    if (!p) return { status: 404 }
    if (acao === 'pagar') {
      const dia = typeof corpo.paymentDate === 'string' && DIA_PAGAMENTO.test(corpo.paymentDate) ? corpo.paymentDate : null
      Object.assign(p, {
        status: corpo.status ?? 'RECEIVED',
        paymentDate: dia,
        clientPaymentDate: dia,
        billingType: corpo.billingType ?? 'PIX',
        ...(corpo.value !== undefined ? { value: corpo.value } : {}),
      })
    } else if (acao === 'vencer') p.status = 'OVERDUE'
    else if (acao === 'estornar') p.status = 'REFUNDED'
    else if (acao === 'apagar') p.deleted = true
    else return { status: 404 }
    return { status: 200, corpo: p }
  }
}
