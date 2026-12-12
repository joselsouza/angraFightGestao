import type { Decimal } from '@prisma/client/runtime/client'

/** BigInt (ids BIGSERIAL do Prisma) → number no JSON, como o Long do Jackson. */
export function replacerJson(_chave: string, valor: unknown): unknown {
  return typeof valor === 'bigint' ? Number(valor) : valor
}

export function num(v: bigint): number
export function num(v: bigint | null | undefined): number | null
export function num(v: bigint | null | undefined): number | null {
  return v === null || v === undefined ? null : Number(v)
}

/** BigDecimal → número no JSON (o Decimal do Prisma serializaria como string). */
export function dec(v: Decimal): number
export function dec(v: Decimal | null | undefined): number | null
export function dec(v: Decimal | null | undefined): number | null {
  return v === null || v === undefined ? null : v.toNumber()
}
