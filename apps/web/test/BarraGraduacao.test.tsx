import type { StatusGraduacao } from '@angrafight/shared'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, test } from 'vitest'
import BarraGraduacao, { projetar, textoEtapa, type StatusBarra } from '../src/components/BarraGraduacao'

const base: StatusGraduacao = {
  alunoId: 1,
  nome: 'Ana',
  foto: null,
  faixa: 'BRANCA',
  graus: 3,
  contandoDesde: '2026-01-01',
  presencas: 18,
  presencasMinimas: 20,
  meses: 0,
  mesesMinimos: 0,
  percentual: 90,
  apto: false,
  sugestaoFaixa: null,
  sugestaoGraus: null,
  situacao: 'AGUARDANDO_TEMPO',
  proximaFaixa: 'BRANCA',
  proximoGrau: 4,
  mesesRestantes: null,
  dataPrevista: null,
  presencasDesdeUltimaGraduacao: 18,
  dataExame: null,
  porTreinos: true,
  treinosRestantes: 2,
}

describe('BarraGraduacao', () => {
  test('texto da próxima etapa', () => {
    expect(textoEtapa(base)).toBe('Próxima etapa: 4º grau · faltam 2 treinos')
    expect(textoEtapa({ ...base, proximaFaixa: null })).toBe('Graduação máxima')
  })

  test('projeção da chamada: +2 treinos completa o requisito', () => {
    const p = projetar<StatusBarra>(base, '2026-03-09', 2)
    expect(p.presencasDesdeUltimaGraduacao).toBe(20)
    expect(p.situacao).toBe('PODE_RECEBER_GRAU')
    expect(p.percentual).toBe(100)
    expect(p.previa).toBe(2)
    // treino antes do início da contagem não muda nada
    expect(projetar(base, '2025-12-31', 2)).toBe(base)
  })

  test('renderiza a versão completa com link para a próxima ação', () => {
    render(
      <MemoryRouter>
        <BarraGraduacao status={{ ...base, situacao: 'PODE_RECEBER_GRAU', treinosRestantes: 0 }} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Pode receber grau')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Próximas graduações' }).getAttribute('href')).toBe('/graduacao/proximas')
  })
})
