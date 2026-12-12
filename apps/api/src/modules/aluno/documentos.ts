import { NegocioException } from '../../lib/erros.js'

/** CPF (11) ou CNPJ (14) só com dígitos; vazio vira null. */
export function cpfOuNull(valor: string | null | undefined): string | null {
  if (valor === null || valor === undefined) return null
  const d = valor.replace(/\D/g, '')
  if (d === '') return null
  if (d.length !== 11 && d.length !== 14) throw new NegocioException('CPF deve ter 11 dígitos (ou CNPJ com 14).')
  return d
}
