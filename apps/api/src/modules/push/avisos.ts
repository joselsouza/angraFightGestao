import type { Logger } from 'pino'
import type { Db } from '../../db.js'
import type { LocalDate } from '../../lib/data.js'

export interface Notificacao {
  titulo: string
  corpo: string
  url: string
  tag: string
}

/** Quem efetivamente entrega a notificação (Web Push, na Sprint 6). */
export interface Entregador {
  paraAluno(alunoId: number, n: Notificacao): void
  paraEquipe(n: Notificacao): void
}

export const entregadorNulo: Entregador = { paraAluno: () => {}, paraEquipe: () => {} }

const MOEDA = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function real(v: number | string | null | undefined): string {
  return v === null || v === undefined ? '' : MOEDA.format(Number(v)).replace(/\u00a0/g, ' ')
}

export function dataBr(d: LocalDate): string {
  const [a, m, dd] = d.split('-')
  return `${dd}/${m}/${a}`
}

/** Avisos de push sobre cobranças (AvisosPush do Java): cada chave só é avisada uma vez. */
export class AvisosPush {
  entregador: Entregador = entregadorNulo

  constructor(
    private readonly db: Db,
    private readonly log?: Logger,
  ) {}

  async primeiraVez(chave: string): Promise<boolean> {
    const n = await this.db.$executeRaw`
      INSERT INTO push_avisos_enviados (chave) VALUES (${chave}) ON CONFLICT (chave) DO NOTHING`
    return n === 1
  }

  private async seguro(f: () => Promise<void>): Promise<void> {
    try {
      await f()
    } catch (e) {
      this.log?.warn({ err: e }, 'Falha ao registrar aviso de push')
    }
  }

  novaMensalidade(mensalidadeId: number, alunoId: number | null, descricao: string, valor: number, vencimento: LocalDate) {
    return this.seguro(async () => {
      if (alunoId === null || !(await this.primeiraVez('mensalidade:' + mensalidadeId))) return
      this.entregador.paraAluno(alunoId, {
        titulo: 'Nova mensalidade',
        corpo: `${descricao} · ${real(valor)} · vence em ${dataBr(vencimento)}`,
        url: '/financeiro',
        tag: 'mensalidade-' + mensalidadeId,
      })
    })
  }

  novaCobranca(chave: string | null, alunoId: number | null, descricao: string, valor: number, vencimento: LocalDate | null) {
    return this.seguro(async () => {
      if (alunoId === null || chave === null || !(await this.primeiraVez('cobranca:' + chave))) return
      this.entregador.paraAluno(alunoId, {
        titulo: 'Nova cobrança',
        corpo: `${descricao} · ${real(valor)}${vencimento ? ' · vence em ' + dataBr(vencimento) : ''}`,
        url: '/financeiro',
        tag: 'cobranca-' + chave,
      })
    })
  }

  pagamentoConfirmado(chave: string | null, nomeAluno: string, valor: number | null, descricao: string | null, url: string) {
    return this.seguro(async () => {
      if (chave === null || !(await this.primeiraVez('pagamento:' + chave))) return
      this.entregador.paraEquipe({
        titulo: 'Pagamento confirmado: ' + nomeAluno,
        corpo: real(valor) + (descricao === null || descricao.trim() === '' ? '' : ' · ' + descricao),
        url,
        tag: 'pagamento-' + chave,
      })
    })
  }
}
