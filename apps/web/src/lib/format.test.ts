import { describe, expect, test } from 'vitest'
import { brl, competenciaLabel, cpfMask, data, exigeDataGraduacao, grausMaximos, idade, iniciais, nomeFaixa, telefoneMask, whatsappLink } from './format'

describe('format', () => {
  test('data ISO vira dd/mm/aaaa e vazio vira travessão', () => {
    expect(data('2026-03-09')).toBe('09/03/2026')
    expect(data('2026-03-09T10:00:00-03:00')).toBe('09/03/2026')
    expect(data(null)).toBe('—')
  })

  test('moeda em reais', () => {
    expect(brl(150).replace(/\s/g, ' ')).toBe('R$ 150,00')
    expect(brl(null).replace(/\s/g, ' ')).toBe('R$ 0,00')
  })

  test('máscaras de telefone e CPF', () => {
    expect(telefoneMask('24999998888')).toBe('(24) 99999-8888')
    expect(telefoneMask('2433334444')).toBe('(24) 3333-4444')
    expect(telefoneMask('24')).toBe('24')
    expect(cpfMask('12345678901')).toBe('123.456.789-01')
    expect(cpfMask('123456')).toBe('123.456')
  })

  test('link do WhatsApp só com telefone', () => {
    expect(whatsappLink('(24) 99999-8888')).toBe('https://wa.me/5524999998888')
    expect(whatsappLink('')).toBeNull()
    expect(whatsappLink(null)).toBeNull()
  })

  test('faixas e graus', () => {
    expect(grausMaximos('PRETA')).toBe(6)
    expect(grausMaximos('AZUL')).toBe(4)
    expect(nomeFaixa('MARROM')).toBe('Marrom')
    expect(exigeDataGraduacao('BRANCA', 0)).toBe(false)
    expect(exigeDataGraduacao('BRANCA', '1')).toBe(true)
    expect(exigeDataGraduacao('AZUL', 0)).toBe(true)
  })

  test('iniciais e competência', () => {
    expect(iniciais('josé da silva')).toBe('JD')
    expect(iniciais('')).toBe('')
    expect(competenciaLabel('2026-03')).toBe('março de 2026')
  })

  test('idade aceita só data válida', () => {
    expect(idade('abc')).toBeNull()
    expect(idade(null)).toBeNull()
    const ano = new Date().getFullYear() - 20
    expect(idade(`${ano}-01-01`)).toBe(20)
  })
})
