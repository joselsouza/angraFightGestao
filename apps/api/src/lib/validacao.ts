import { z } from 'zod'
import { ehDataValida, type LocalDate } from './data.js'
import { ValidacaoException } from './erros.js'
import { idiomaAtual } from './idioma.js'
import { hoje as hojeNoFuso } from './tempo.js'

export const FORMATO_INVALIDO = 'Dados enviados em formato inválido.'

const pt = () => idiomaAtual() === 'pt'

export const MSG = {
  get naoBranco() {
    return pt() ? 'não deve estar em branco' : 'must not be blank'
  },
  get naoNulo() {
    return pt() ? 'não deve ser nulo' : 'must not be null'
  },
  get naoVazio() {
    return pt() ? 'não deve estar vazio' : 'must not be empty'
  },
  tamanho: (min: number, max: number) =>
    pt() ? `tamanho deve ser entre ${min} e ${max}` : `size must be between ${min} and ${max}`,
  get email() {
    return pt() ? 'deve ser um endereço de e-mail bem formado' : 'must be a well-formed email address'
  },
  padrao: (re: string) => (pt() ? `deve corresponder a "${re}"` : `must match "${re}"`),
  min: (v: number) => (pt() ? `deve ser maior que ou igual à ${v}` : `must be greater than or equal to ${v}`),
  max: (v: number) => (pt() ? `deve ser menor que ou igual à ${v}` : `must be less than or equal to ${v}`),
  minDecimal: (v: string) => (pt() ? `deve ser maior que ou igual a ${v}` : `must be greater than or equal to ${v}`),
  maiorQue: (v: string | number) => (pt() ? `deve ser maior que ${v}` : `must be greater than ${v}`),
  get positivo() {
    return pt() ? 'deve ser maior que 0' : 'must be greater than 0'
  },
  get positivoOuZero() {
    return pt() ? 'deve ser maior ou igual a 0' : 'must be greater than or equal to 0'
  },
  get passado() {
    return pt() ? 'deve ser uma data passada' : 'must be a past date'
  },
  get passadoOuPresente() {
    return pt() ? 'deve ser uma data passada ou presente' : 'must be a date in the past or in the present'
  },
}

type Ctx = z.RefinementCtx

function formato(ctx: Ctx): typeof z.NEVER {
  ctx.addIssue({ code: 'custom', message: FORMATO_INVALIDO, params: { formato: true } })
  return z.NEVER
}

function regra(ctx: Ctx, message: string): void {
  ctx.addIssue({ code: 'custom', message })
}

export interface RegrasTexto {
  naoBranco?: boolean
  msgNaoBranco?: string
  naoNulo?: boolean
  naoVazio?: boolean
  min?: number
  max?: number
  msgTamanho?: string
  email?: boolean
  msgEmail?: string
  padrao?: string
  msgPadrao?: string
}

function validarTexto(val: unknown, r: RegrasTexto, ctx: Ctx): string | null {
  if (val === undefined || val === null) {
    if (r.naoBranco) regra(ctx, r.msgNaoBranco ?? MSG.naoBranco)
    else if (r.naoVazio) regra(ctx, MSG.naoVazio)
    else if (r.naoNulo) regra(ctx, MSG.naoNulo)
    return null
  }
  let s: string
  if (typeof val === 'string') s = val
  else if (typeof val === 'number' || typeof val === 'boolean') s = String(val)
  else return formato(ctx)
  if (r.naoBranco && s.trim() === '') regra(ctx, r.msgNaoBranco ?? MSG.naoBranco)
  if (r.naoVazio && s === '') regra(ctx, MSG.naoVazio)
  if (r.min !== undefined || r.max !== undefined) {
    const min = r.min ?? 0
    const max = r.max ?? 2147483647
    if (s.length < min || s.length > max) regra(ctx, r.msgTamanho ?? MSG.tamanho(min, max))
  }
  if (r.email && s !== '' && !/^[^@\s]+@[^@\s]+$/.test(s)) regra(ctx, r.msgEmail ?? MSG.email)
  if (r.padrao !== undefined && !new RegExp(`^(?:${r.padrao})$`).test(s)) {
    regra(ctx, r.msgPadrao ?? MSG.padrao(r.padrao))
  }
  return s
}

export function texto(r: RegrasTexto = {}) {
  return z.unknown().transform((v, ctx) => validarTexto(v, r, ctx))
}

export function textoObrigatorio(r: RegrasTexto = {}) {
  return z.unknown().transform((v, ctx) => validarTexto(v, { naoBranco: true, ...r }, ctx) as string)
}

export interface RegrasNumero {
  naoNulo?: boolean
  msgNaoNulo?: string
  min?: number
  max?: number
  positivo?: boolean
  positivoOuZero?: boolean
  maiorQue?: number
  minDecimal?: string
  msgMinDecimal?: string
  inteiro?: boolean
}

function validarNumero(val: unknown, r: RegrasNumero, ctx: Ctx): number | null {
  if (val === undefined || val === null) {
    if (r.naoNulo) regra(ctx, r.msgNaoNulo ?? MSG.naoNulo)
    return null
  }
  let n: number
  if (typeof val === 'number') n = val
  else if (typeof val === 'string' && val.trim() !== '' && !Number.isNaN(Number(val))) n = Number(val)
  else return formato(ctx)
  if (!Number.isFinite(n)) return formato(ctx)
  if (r.inteiro && !Number.isInteger(n)) {
    n = Math.trunc(n)
  }
  if (r.min !== undefined && n < r.min) regra(ctx, MSG.min(r.min))
  if (r.max !== undefined && n > r.max) regra(ctx, MSG.max(r.max))
  if (r.positivo && !(n > 0)) regra(ctx, MSG.positivo)
  if (r.positivoOuZero && !(n >= 0)) regra(ctx, MSG.positivoOuZero)
  if (r.maiorQue !== undefined && !(n > r.maiorQue)) regra(ctx, MSG.maiorQue(r.maiorQue))
  if (r.minDecimal !== undefined && n < Number(r.minDecimal)) regra(ctx, r.msgMinDecimal ?? MSG.minDecimal(r.minDecimal))
  return n
}

export function numero(r: RegrasNumero = {}) {
  return z.unknown().transform((v, ctx) => validarNumero(v, r, ctx))
}

export function inteiro(r: RegrasNumero = {}) {
  return numero({ ...r, inteiro: true })
}

export function inteiroPrimitivo(r: Omit<RegrasNumero, 'naoNulo'> = {}) {
  return z.unknown().transform((v, ctx) => validarNumero(v ?? 0, { ...r, inteiro: true }, ctx) as number)
}

export function numeroObrigatorio(r: RegrasNumero = {}) {
  return z.unknown().transform((v, ctx) => validarNumero(v, { naoNulo: true, ...r }, ctx) as number)
}

export function inteiroObrigatorio(r: RegrasNumero = {}) {
  return numeroObrigatorio({ ...r, inteiro: true })
}

function validarBooleano(val: unknown, ctx: Ctx): boolean | null {
  if (val === undefined || val === null) return null
  if (typeof val === 'boolean') return val
  if (val === 'true') return true
  if (val === 'false') return false
  return formato(ctx)
}

export function booleano(r: { naoNulo?: boolean } = {}) {
  return z.unknown().transform((v, ctx) => {
    const b = validarBooleano(v, ctx)
    if (b === null && r.naoNulo) regra(ctx, MSG.naoNulo)
    return b
  })
}

export function booleanoPrimitivo() {
  return z.unknown().transform((v, ctx) => validarBooleano(v, ctx) ?? false)
}

export interface RegrasData {
  naoNulo?: boolean
  msgNaoNulo?: string
  passado?: boolean
  msgPassado?: string
  passadoOuPresente?: boolean
  msgPassadoOuPresente?: string
  hoje?: () => LocalDate
}

function validarData(val: unknown, r: RegrasData, ctx: Ctx): LocalDate | null {
  if (val === undefined || val === null) {
    if (r.naoNulo) regra(ctx, r.msgNaoNulo ?? MSG.naoNulo)
    return null
  }
  if (!ehDataValida(val)) return formato(ctx)
  const hoje = (r.hoje ?? hojeNoFuso)()
  if (r.passado && !(val < hoje)) regra(ctx, r.msgPassado ?? MSG.passado)
  if (r.passadoOuPresente && val > hoje) regra(ctx, r.msgPassadoOuPresente ?? MSG.passadoOuPresente)
  return val
}

export function data(r: RegrasData = {}) {
  return z.unknown().transform((v, ctx) => validarData(v, r, ctx))
}

export function dataObrigatoria(r: RegrasData = {}) {
  return z.unknown().transform((v, ctx) => validarData(v, { naoNulo: true, ...r }, ctx) as LocalDate)
}

export function hora(r: { naoNulo?: boolean } = {}) {
  return z.unknown().transform((v, ctx) => {
    if (v === undefined || v === null) {
      if (r.naoNulo) regra(ctx, MSG.naoNulo)
      return null
    }
    const m = typeof v === 'string' ? /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,9})?)?$/.exec(v) : null
    if (!m) return formato(ctx)
    return `${m[1]}:${m[2]}:${m[3] ?? '00'}`
  })
}

export function enumeracao<const T extends readonly string[]>(
  valores: T,
  r: { naoNulo?: boolean; msgNaoNulo?: string } = {},
) {
  return z.unknown().transform((v, ctx): T[number] | null => {
    if (v === undefined || v === null) {
      if (r.naoNulo) regra(ctx, r.msgNaoNulo ?? MSG.naoNulo)
      return null
    }
    if (typeof v !== 'string' || !valores.includes(v)) return formato(ctx)
    return v as T[number]
  })
}

export function enumeracaoObrigatoria<const T extends readonly string[]>(valores: T, msgNaoNulo?: string) {
  return enumeracao(valores, { naoNulo: true, msgNaoNulo }) as unknown as z.ZodType<T[number], unknown>
}

function aninhado<S extends z.ZodType>(schema: S, v: unknown, ctx: Ctx, prefixo: PropertyKey[]): z.output<S> {
  const r = schema.safeParse(v)
  if (r.success) return r.data
  for (const i of r.error.issues) {
    ctx.addIssue({ code: 'custom', message: i.message, path: [...prefixo, ...i.path] })
  }
  return z.NEVER
}

export function lista<S extends z.ZodType>(
  item: S,
  r: { naoNulo?: boolean; naoVazio?: boolean; max?: number; itemNaoNulo?: boolean } = {},
) {
  return z.unknown().transform((v, ctx): z.output<S>[] | null => {
    if (v === undefined || v === null) {
      if (r.naoVazio) regra(ctx, MSG.naoVazio)
      else if (r.naoNulo) regra(ctx, MSG.naoNulo)
      return null
    }
    if (!Array.isArray(v)) return formato(ctx)
    if (r.naoVazio && v.length === 0) regra(ctx, MSG.naoVazio)
    if (r.max !== undefined && v.length > r.max) regra(ctx, MSG.tamanho(0, r.max))
    return v.map((e, i) => {
      if (e === null || e === undefined) {
        if (r.itemNaoNulo) ctx.addIssue({ code: 'custom', message: MSG.naoNulo, path: [i] })
        return null as z.output<S>
      }
      return aninhado(item, e, ctx, [i])
    })
  })
}

function completar(shape: z.ZodRawShape, v: unknown): unknown {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return v
  const r: Record<string, unknown> = {}
  for (const k of Object.keys(shape)) r[k] = null
  return { ...r, ...(v as Record<string, unknown>) }
}

export function objeto<S extends z.ZodRawShape>(shape: S) {
  return z
    .unknown()
    .superRefine((v, ctx) => {
      if (v === null || typeof v !== 'object' || Array.isArray(v)) formato(ctx)
    })
    .transform((v) => completar(shape, v))
    .pipe(z.object(shape))
}

export function objetoOpcional<S extends z.ZodRawShape>(shape: S) {
  const obj = z.object(shape)
  return z.unknown().transform((v, ctx): z.output<typeof obj> | null => {
    if (v === undefined || v === null) return null
    if (typeof v !== 'object' || Array.isArray(v)) return formato(ctx)
    return aninhado(obj, completar(shape, v), ctx, [])
  })
}

export function lerCorpo<S extends z.ZodType>(schema: S, corpo: unknown): z.output<S> {
  const r = schema.safeParse(corpo)
  if (r.success) return r.data
  const issues = r.error.issues
  if (issues.some((i) => i.message === FORMATO_INVALIDO || i.code === 'invalid_type')) {
    throw new ValidacaoException(FORMATO_INVALIDO)
  }
  const caminho = (p: PropertyKey[]) =>
    p.reduce<string>((acc, k) => (typeof k === 'number' ? `${acc}[${k}]` : acc ? `${acc}.${String(k)}` : String(k)), '')
  throw new ValidacaoException(issues.map((i) => `${caminho(i.path)}: ${i.message}`).join('; '))
}
