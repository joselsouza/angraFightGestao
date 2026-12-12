import type { Turma } from '@angrafight/shared'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { diaSemana, faixaHorario, lerValorTurma, opcoesDaData, sugerirOpcao, valorTurma } from './turmas'

const turma = (id: number, horarios: [number, string, string][], ativo = true): Turma => ({
  id,
  nome: `Turma ${id}`,
  professor: null,
  descricao: null,
  ativo,
  presencas: 0,
  horarios: horarios.map(([diaSemana, inicio, fim], i) => ({ id: id * 10 + i, diaSemana, inicio, fim })),
})

describe('turmas', () => {
  afterEach(() => vi.useRealTimers())

  test('dia da semana com domingo = 7', () => {
    expect(diaSemana('2026-03-09')).toBe(1) // segunda
    expect(diaSemana('2026-03-15')).toBe(7) // domingo
  })

  test('valor do seletor ida e volta', () => {
    expect(valorTurma(3, 31)).toBe('3:31')
    expect(valorTurma(3)).toBe('3')
    expect(valorTurma(null)).toBe('')
    expect(lerValorTurma('3:31')).toEqual({ turmaId: 3, horarioId: 31 })
    expect(lerValorTurma('3')).toEqual({ turmaId: 3, horarioId: null })
    expect(lerValorTurma('')).toEqual({ turmaId: null, horarioId: null })
  })

  test('faixa de horário sem segundos', () => {
    expect(faixaHorario({ inicio: '19:00:00', fim: '20:30:00' })).toBe('19:00–20:30')
  })

  test('opções do dia ordenadas pelo início e turmas inativas fora', () => {
    const turmas = [turma(1, [[1, '19:00:00', '20:30:00']]), turma(2, [[1, '07:00:00', '08:00:00'], [3, '07:00:00', '08:00:00']]), turma(3, [[1, '10:00:00', '11:00:00']], false)]
    const { doDia, outras } = opcoesDaData(turmas, '2026-03-09')
    expect(doDia.map((o) => o.valor)).toEqual(['2:20', '1:10'])
    expect(outras.map((o) => o.valor)).toEqual(['1', '2'])
  })

  test('sugestão: horário em andamento hoje, primeiro horário em outro dia, turma única sem grade', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 2, 9, 12, 0))
    const turmas = [turma(1, [[1, '19:00:00', '20:30:00']]), turma(2, [[1, '07:00:00', '08:00:00']])]
    const opcoes = opcoesDaData(turmas, '2026-03-09')
    expect(sugerirOpcao(opcoes, '2026-03-09', '2026-03-09')).toBe('1:10')
    expect(sugerirOpcao(opcoes, '2026-03-09', '2026-03-10')).toBe('2:20')
    expect(sugerirOpcao(opcoesDaData([turma(5, [])], '2026-03-09'), '2026-03-09', '2026-03-09')).toBe('5')
  })
})
