import { anoMesDe, type AnoMes, type LocalDate } from './data.js'

/**
 * Relógio da aplicação (o Clock do Java), sempre no fuso da academia.
 * Nos testes, use vi.setSystemTime para fixar o "agora".
 */
export const FUSO = 'America/Sao_Paulo'

let fuso = FUSO

export function definirFuso(novo: string): void {
  fuso = novo
}

export function fusoAtual(): string {
  return fuso
}

export function agora(): Date {
  return new Date()
}

function partesNoFuso(d: Date): Record<string, string> {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  })
  const r: Record<string, string> = {}
  for (const p of f.formatToParts(d)) r[p.type] = p.value
  return r
}

/** LocalDate.now(clock). */
export function hoje(): LocalDate {
  const p = partesNoFuso(agora())
  return `${p.year}-${p.month}-${p.day}`
}

/** YearMonth.now(clock). */
export function mesAtual(): AnoMes {
  return anoMesDe(hoje())
}

/** LocalDate de um instante, no fuso da academia. */
export function dataNoFuso(d: Date): LocalDate {
  const p = partesNoFuso(d)
  return `${p.year}-${p.month}-${p.day}`
}

/** "HH:mm" de um instante, no fuso da academia. */
export function horaNoFuso(d: Date): string {
  const p = partesNoFuso(d)
  return `${p.hour}:${p.minute}`
}

/**
 * OffsetDateTime como o Jackson do Spring escreve (ex.: "2026-12-12T11:12:20.093-03:00"),
 * ajustado para o fuso da academia.
 */
export function offsetDateTime(d: Date): string
export function offsetDateTime(d: Date | null | undefined): string | null
export function offsetDateTime(d: Date | null | undefined): string | null {
  if (!d) return null
  const p = partesNoFuso(d)
  const ms = d.getUTCMilliseconds()
  const frac = ms ? '.' + String(ms).padStart(3, '0') : ''
  const off = (p.timeZoneName ?? 'GMT').replace('GMT', '') || 'Z'
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${frac}${off}`
}

/** Instant como o Jackson escreve (UTC, "Z"). */
export function instant(d: Date): string {
  return d.toISOString()
}
