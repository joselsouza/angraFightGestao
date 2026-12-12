/**
 * Datas no estilo java.time. LocalDate é representado como string "AAAA-MM-DD"; a conversão
 * para o Date do Prisma (colunas DATE chegam como meia-noite UTC) fica só nas bordas.
 */

export type LocalDate = string

const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})$/

function partes(d: LocalDate): [number, number, number] {
  const m = RE_DATA.exec(d)
  if (!m) throw new RangeError(`Data inválida: ${d}`)
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

function doisDigitos(n: number): string {
  return String(n).padStart(2, '0')
}

function montar(ano: number, mes: number, dia: number): LocalDate {
  return `${String(ano).padStart(4, '0')}-${doisDigitos(mes)}-${doisDigitos(dia)}`
}

export function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate()
}

/** Valida e normaliza "AAAA-MM-DD" (lança RangeError se a data não existe). */
export function dataValida(s: string): LocalDate {
  const [a, m, d] = partes(s)
  if (m < 1 || m > 12 || d < 1 || d > diasNoMes(a, m)) throw new RangeError(`Data inválida: ${s}`)
  return s
}

export function ehDataValida(s: unknown): s is LocalDate {
  if (typeof s !== 'string') return false
  try {
    dataValida(s)
    return true
  } catch {
    return false
  }
}

export function ano(d: LocalDate): number {
  return partes(d)[0]
}
export function mes(d: LocalDate): number {
  return partes(d)[1]
}
export function dia(d: LocalDate): number {
  return partes(d)[2]
}

export function de(anoN: number, mesN: number, diaN: number): LocalDate {
  return dataValida(montar(anoN, mesN, diaN))
}

function paraEpochDia(d: LocalDate): number {
  const [a, m, di] = partes(d)
  return Date.UTC(a, m - 1, di) / 86_400_000
}

function deEpochDia(n: number): LocalDate {
  const dt = new Date(n * 86_400_000)
  return montar(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

export function somarDias(d: LocalDate, n: number): LocalDate {
  return deEpochDia(paraEpochDia(d) + n)
}

/** Igual ao LocalDate.plusMonths: ajusta o dia para o último do mês quando necessário. */
export function somarMeses(d: LocalDate, n: number): LocalDate {
  const [a, m, di] = partes(d)
  const total = a * 12 + (m - 1) + n
  const na = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return montar(na, nm, Math.min(di, diasNoMes(na, nm)))
}

export function somarAnos(d: LocalDate, n: number): LocalDate {
  return somarMeses(d, n * 12)
}

/** ChronoUnit.DAYS.between(a, b). */
export function diasEntre(a: LocalDate, b: LocalDate): number {
  return paraEpochDia(b) - paraEpochDia(a)
}

/** ChronoUnit.MONTHS.between(a, b): meses completos (pode ser negativo). */
export function mesesEntre(a: LocalDate, b: LocalDate): number {
  const [aa, am, ad] = partes(a)
  const [ba, bm, bd] = partes(b)
  let total = (ba * 12 + bm) - (aa * 12 + am)
  if (total > 0 && bd < ad) total--
  else if (total < 0 && bd > ad) total++
  return total
}

/** Period.between(a, b).getYears(). */
export function anosEntre(a: LocalDate, b: LocalDate): number {
  const m = mesesEntre(a, b)
  return m < 0 ? Math.ceil(m / 12) : Math.floor(m / 12)
}

export function compararDatas(a: LocalDate, b: LocalDate): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function primeiroDiaDoMes(d: LocalDate): LocalDate {
  const [a, m] = partes(d)
  return montar(a, m, 1)
}

export function ultimoDiaDoMes(d: LocalDate): LocalDate {
  const [a, m] = partes(d)
  return montar(a, m, diasNoMes(a, m))
}

export function comDia(d: LocalDate, novoDia: number): LocalDate {
  const [a, m] = partes(d)
  return de(a, m, novoDia)
}

/** DayOfWeek ISO: 1 = segunda ... 7 = domingo. */
export function diaDaSemana(d: LocalDate): number {
  const w = new Date(paraEpochDia(d) * 86_400_000).getUTCDay()
  return w === 0 ? 7 : w
}

/** Coluna DATE do Prisma (meia-noite UTC) → LocalDate. */
export function dataDoBanco(d: Date): LocalDate
export function dataDoBanco(d: Date | null | undefined): LocalDate | null
export function dataDoBanco(d: Date | null | undefined): LocalDate | null {
  if (!d) return null
  return montar(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

/** LocalDate → Date para gravar numa coluna DATE do Prisma. */
export function dataParaBanco(d: LocalDate): Date
export function dataParaBanco(d: LocalDate | null | undefined): Date | null
export function dataParaBanco(d: LocalDate | null | undefined): Date | null {
  if (!d) return null
  const [a, m, di] = partes(d)
  return new Date(Date.UTC(a, m - 1, di))
}

/** YearMonth "AAAA-MM". */
export type AnoMes = string

export function anoMesValido(s: string): AnoMes {
  const m = /^(\d{4})-(\d{2})$/.exec(s)
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw new RangeError(`Mês inválido: ${s}`)
  return s
}

export function anoMesDe(d: LocalDate): AnoMes {
  return d.slice(0, 7)
}

export function inicioDoAnoMes(am: AnoMes): LocalDate {
  return `${anoMesValido(am)}-01`
}
