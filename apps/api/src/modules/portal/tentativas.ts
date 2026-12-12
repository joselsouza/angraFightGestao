import { HttpErro } from '../../lib/erros.js'

export const MAX_FALHAS = 5
const BLOQUEIO_MS = 15 * 60 * 1000
const LIMITE_ENTRADAS = 10_000

interface Janela {
  falhas: number
  inicio: number
}

/** Limite de tentativas de login por CPF, em memória (TentativasLogin do Java). */
export class TentativasLogin {
  private porCpf = new Map<string, Janela>()

  constructor(private readonly agora: () => number = () => Date.now()) {}

  private expirou(j: Janela): boolean {
    return j.inicio + BLOQUEIO_MS < this.agora()
  }

  verificar(cpf: string): void {
    const j = this.porCpf.get(cpf)
    if (j && j.falhas >= MAX_FALHAS && !this.expirou(j)) {
      throw new HttpErro(429, 'Muitas tentativas com este CPF. Aguarde 15 minutos e tente de novo.')
    }
  }

  falhou(cpf: string): void {
    if (this.porCpf.size > LIMITE_ENTRADAS) {
      for (const [k, j] of this.porCpf) if (this.expirou(j)) this.porCpf.delete(k)
    }
    const j = this.porCpf.get(cpf)
    this.porCpf.set(cpf, !j || this.expirou(j) ? { falhas: 1, inicio: this.agora() } : { falhas: j.falhas + 1, inicio: j.inicio })
  }

  limpar(cpf: string): void {
    this.porCpf.delete(cpf)
  }
}
