import { describe, expect, it } from 'vitest'
import { anosEntre, diaDaSemana, diasEntre, mesesEntre, somarMeses } from './data.js'
import { offsetDateTime } from './tempo.js'

describe('datas no estilo java.time', () => {
  it('plusMonths ajusta para o último dia do mês', () => {
    expect(somarMeses('2026-01-31', 1)).toBe('2026-02-28')
    expect(somarMeses('2024-01-31', 1)).toBe('2024-02-29')
    expect(somarMeses('2026-03-15', -3)).toBe('2025-12-15')
  })

  it('ChronoUnit.MONTHS.between conta só meses completos', () => {
    expect(mesesEntre('2026-01-15', '2026-05-14')).toBe(3)
    expect(mesesEntre('2026-01-15', '2026-05-15')).toBe(4)
    expect(mesesEntre('2026-05-15', '2026-01-16')).toBe(-3)
    expect(anosEntre('2008-12-13', '2026-12-12')).toBe(17)
    expect(anosEntre('2008-12-12', '2026-12-12')).toBe(18)
  })

  it('dias entre e dia da semana ISO', () => {
    expect(diasEntre('2026-12-01', '2026-12-12')).toBe(11)
    expect(diaDaSemana('2026-12-14')).toBe(1)
    expect(diaDaSemana('2026-12-13')).toBe(7)
  })

  it('OffsetDateTime no fuso de São Paulo', () => {
    expect(offsetDateTime(new Date('2026-12-12T14:12:20.093Z'))).toBe('2026-12-12T11:12:20.093-03:00')
    expect(offsetDateTime(new Date('2026-12-12T14:12:20.000Z'))).toBe('2026-12-12T11:12:20-03:00')
  })
})
