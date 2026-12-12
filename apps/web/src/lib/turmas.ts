import type { Horario, Turma, TurmaPortal } from '@angrafight/shared'

export const DIAS = [
  { n: 1, nome: 'Segunda', curto: 'Seg' },
  { n: 2, nome: 'Terça', curto: 'Ter' },
  { n: 3, nome: 'Quarta', curto: 'Qua' },
  { n: 4, nome: 'Quinta', curto: 'Qui' },
  { n: 5, nome: 'Sexta', curto: 'Sex' },
  { n: 6, nome: 'Sábado', curto: 'Sáb' },
  { n: 7, nome: 'Domingo', curto: 'Dom' },
] as const

export const nomeDia = (n: number): string => DIAS.find((d) => d.n === n)?.nome || ''

export const hora = (t: string | null | undefined): string => (t ? t.slice(0, 5) : '')

export const faixaHorario = (h: { inicio: string | null; fim: string | null }): string => `${hora(h.inicio)}–${hora(h.fim)}`

export function diaSemana(iso: string): number {
  const d = new Date(`${iso}T12:00:00`).getDay()
  return d === 0 ? 7 : d
}

export const valorTurma = (turmaId: number | null | undefined, horarioId?: number | null): string =>
  turmaId ? (horarioId ? `${turmaId}:${horarioId}` : `${turmaId}`) : ''

export function lerValorTurma(v: string | null | undefined): { turmaId: number | null; horarioId: number | null } {
  if (!v) return { turmaId: null, horarioId: null }
  const [t, h] = v.split(':').map(Number)
  return { turmaId: t || null, horarioId: h || null }
}

type TurmaComHorarios = (Turma | TurmaPortal) & { ativo?: boolean }

export interface OpcaoTurma<T extends TurmaComHorarios = TurmaComHorarios> {
  valor: string
  turma: T
  horario: Horario | null
}

export interface OpcoesDaData<T extends TurmaComHorarios = TurmaComHorarios> {
  doDia: (OpcaoTurma<T> & { horario: Horario })[]
  outras: OpcaoTurma<T>[]
}

export function opcoesDaData<T extends TurmaComHorarios>(turmas: T[], iso: string): OpcoesDaData<T> {
  const dia = diaSemana(iso)
  const doDia: OpcoesDaData<T>['doDia'] = []
  const outras: OpcaoTurma<T>[] = []
  for (const t of turmas.filter((x) => x.ativo !== false)) {
    const hs = t.horarios.filter((h) => h.diaSemana === dia)
    hs.forEach((h) => doDia.push({ valor: valorTurma(t.id, h.id), turma: t, horario: h }))
    outras.push({ valor: valorTurma(t.id), turma: t, horario: null })
  }
  doDia.sort((a, b) => a.horario.inicio.localeCompare(b.horario.inicio))
  return { doDia, outras }
}

export function sugerirOpcao(opcoes: OpcoesDaData, iso: string, hoje: string): string {
  const { doDia, outras } = opcoes
  if (doDia.length && iso === hoje) {
    const agora = new Date().toTimeString().slice(0, 5)
    const atual = doDia.find((o) => hora(o.horario.fim) >= agora)
    return (atual ?? doDia[doDia.length - 1]!).valor
  }
  if (doDia.length) return doDia[0]!.valor
  return outras.length === 1 ? outras[0]!.valor : ''
}
