import type { Db } from '../../db.js'
import { dataValida, type LocalDate } from '../../lib/data.js'
import { HttpErro } from '../../lib/erros.js'

type Tx = Pick<Db, 'alunos' | 'responsaveis'>

export interface Responsavel {
  id: bigint
  nome: string
  cpf: string
  email: string | null
  telefone: string
  asaasCustomerId: string | null
}

/**
 * O aluno como entidade editável (como o JPA fazia): o cobrador altera CPF, e-mail e o
 * cliente no Asaas e `salvarPagador` grava só o que mudou.
 */
export interface AlunoPagador {
  id: bigint
  nome: string
  telefone: string | null
  cpf: string | null
  email: string | null
  asaasCustomerId: string | null
  responsavel: Responsavel | null
  readonly original: { cpf: string | null; email: string | null; asaasCustomerId: string | null; respCliente: string | null }
}

export const INCLUIR_PAGADOR = { responsaveis: true } as const

type LinhaAluno = {
  id: bigint
  nome: string
  telefone: string | null
  cpf: string | null
  email: string | null
  asaas_customer_id: string | null
  responsaveis: { id: bigint; nome: string; cpf: string; email: string | null; telefone: string; asaas_customer_id: string | null } | null
}

export function pagadorDe(a: LinhaAluno): AlunoPagador {
  const r = a.responsaveis
  return {
    id: a.id,
    nome: a.nome,
    telefone: a.telefone,
    cpf: a.cpf,
    email: a.email,
    asaasCustomerId: a.asaas_customer_id,
    responsavel: r
      ? { id: r.id, nome: r.nome, cpf: r.cpf, email: r.email, telefone: r.telefone, asaasCustomerId: r.asaas_customer_id }
      : null,
    original: { cpf: a.cpf, email: a.email, asaasCustomerId: a.asaas_customer_id, respCliente: r?.asaas_customer_id ?? null },
  }
}

export function cpfDoPagador(a: AlunoPagador): string | null {
  return a.responsavel ? a.responsavel.cpf : a.cpf
}

export async function salvarPagador(tx: Tx, a: AlunoPagador): Promise<void> {
  const o = a.original
  if (a.cpf !== o.cpf || a.email !== o.email || a.asaasCustomerId !== o.asaasCustomerId) {
    await tx.alunos.update({
      where: { id: a.id },
      data: { cpf: a.cpf, email: a.email, asaas_customer_id: a.asaasCustomerId },
    })
  }
  if (a.responsavel && a.responsavel.asaasCustomerId !== o.respCliente) {
    await tx.responsaveis.update({
      where: { id: a.responsavel.id },
      data: { asaas_customer_id: a.responsavel.asaasCustomerId },
    })
  }
  Object.assign(a.original, {
    cpf: a.cpf,
    email: a.email,
    asaasCustomerId: a.asaasCustomerId,
    respCliente: a.responsavel?.asaasCustomerId ?? null,
  })
}

/** LocalDate.parse(iso.substring(0, 10)); vazio → null. */
export function dataAsaas(iso: string | null | undefined): LocalDate | null {
  if (iso === null || iso === undefined || iso.trim() === '') return null
  const s = iso.substring(0, 10)
  try {
    return dataValida(s)
  } catch {
    throw new HttpErro(400, `Data inválida: ${s}`)
  }
}
