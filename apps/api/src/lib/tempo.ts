import { anoMesDe, type AnoMes, type LocalDate } from './data.js'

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

export function hoje(): LocalDate {
  const p = partesNoFuso(agora())
  return `${p.year}-${p.month}-${p.day}`
}

export function mesAtual(): AnoMes {
  return anoMesDe(hoje())
}

export function dataNoFuso(d: Date): LocalDate {
  const p = partesNoFuso(d)
  return `${p.year}-${p.month}-${p.day}`
}

export function horaNoFuso(d: Date): string {
  const p = partesNoFuso(d)
  return `${p.hour}:${p.minute}`
}

export function inicioDoDia(d: LocalDate): Date {
  const meiaNoiteUtc = Date.parse(`${d}T00:00:00Z`)
  const deslocamento = (instante: number) => {
    const off = (partesNoFuso(new Date(instante)).timeZoneName ?? 'GMT').replace('GMT', '')
    const m = /^([+-])(\d{2}):(\d{2})$/.exec(off)
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 60_000 : 0
  }
  let t = meiaNoiteUtc - deslocamento(meiaNoiteUtc)
  t = meiaNoiteUtc - deslocamento(t)
  return new Date(t)
}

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

export function instant(d: Date): string {
  return d.toISOString()
}
