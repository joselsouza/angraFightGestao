import type { Faixa } from '@angrafight/shared'
import { describe, expect, it } from 'vitest'
import { somarDias, somarMeses, type LocalDate } from '../../lib/data.js'
import { calcular, escolherPlanos, type AlunoGraduacao, type PlanoFaixa, type Regra } from './calculo.js'

const HOJE = '2026-11-20'
const menosMeses = (n: number) => somarMeses(HOJE, -n)

function aluno(faixa: Faixa, graus: number, ultimaGraduacao: LocalDate | null, conferida: boolean): AlunoGraduacao {
  return {
    id: 1,
    nome: 'Fulano',
    foto: null,
    faixa,
    graus,
    dataInicio: '2020-01-10',
    dataUltimaGraduacao: ultimaGraduacao,
    graduacaoConferida: conferida,
    dataExameFaixa: null,
  }
}

const regra = (presencas: number, mesesFaixa: number, mesesGrau = mesesFaixa): Regra => ({
  presencasMinimas: presencas,
  mesesMinimos: mesesFaixa,
  mesesMinimosGrau: mesesGrau,
})

const calc = (a: AlunoGraduacao, mesesMinimos: number, presencas: number) => calcular(a, regra(100, mesesMinimos), presencas, HOJE)

describe('calcular (port do GraduacaoServiceTest)', () => {
  it('aguardando tempo', () => {
    const s = calc(aluno('AZUL', 1, menosMeses(2), true), 6, 40)
    expect(s).toMatchObject({
      situacao: 'AGUARDANDO_TEMPO',
      apto: false,
      proximaFaixa: 'AZUL',
      proximoGrau: 2,
      mesesRestantes: 4,
      dataPrevista: somarMeses(menosMeses(2), 6),
      presencasDesdeUltimaGraduacao: 40,
      percentual: 33,
    })
  })

  it('pode receber grau: a frequência não bloqueia', () => {
    const s = calc(aluno('AZUL', 1, menosMeses(7), true), 6, 3)
    expect(s).toMatchObject({
      situacao: 'PODE_RECEBER_GRAU',
      apto: true,
      proximaFaixa: 'AZUL',
      proximoGrau: 2,
      mesesRestantes: 0,
      presencasDesdeUltimaGraduacao: 3,
      presencasMinimas: 100,
      percentual: 100,
    })
  })

  it('apto ao exame de faixa com graus completos', () => {
    const s = calc(aluno('AZUL', 4, menosMeses(6), true), 6, 0)
    expect(s).toMatchObject({ situacao: 'APTO_EXAME_FAIXA', apto: true, proximaFaixa: 'ROXA', proximoGrau: 0, dataExame: null })
  })

  it('graus completos mas sem tempo: aguarda', () => {
    const s = calc(aluno('AZUL', 4, menosMeses(1), true), 6, 50)
    expect(s).toMatchObject({ situacao: 'AGUARDANDO_TEMPO', proximaFaixa: 'ROXA', mesesRestantes: 5 })
  })

  it('exame agendado', () => {
    const a = { ...aluno('AZUL', 4, menosMeses(8), true), dataExameFaixa: somarDias(HOJE, 10) }
    expect(calc(a, 6, 0)).toMatchObject({ situacao: 'EXAME_AGENDADO', apto: true, dataExame: somarDias(HOJE, 10), proximaFaixa: 'ROXA' })
  })

  it('em conferência: cadastro não conferido', () => {
    const s = calc(aluno('AZUL', 2, somarMeses(HOJE, -24), false), 6, 30)
    expect(s).toMatchObject({ situacao: 'EM_CONFERENCIA', apto: false, mesesRestantes: null, dataPrevista: null, proximaFaixa: 'AZUL', proximoGrau: 3 })
  })

  it('em conferência: sem data fora da branca zero não usa a matrícula', () => {
    const s = calc(aluno('BRANCA', 2, null, true), 3, 30)
    expect(s).toMatchObject({ situacao: 'EM_CONFERENCIA', contandoDesde: null, presencasDesdeUltimaGraduacao: 0, mesesRestantes: null, dataPrevista: null })
  })

  it('branca zero sem data conta desde a matrícula', () => {
    const a = { ...aluno('BRANCA', 0, null, true), dataInicio: menosMeses(1) }
    expect(calc(a, 3, 8)).toMatchObject({
      situacao: 'AGUARDANDO_TEMPO',
      contandoDesde: menosMeses(1),
      mesesRestantes: 2,
      proximaFaixa: 'BRANCA',
      proximoGrau: 1,
    })
  })

  it('sem regra: nada é exigido', () => {
    const s = calcular(aluno('ROXA', 0, HOJE, true), null, 0, HOJE)
    expect(s).toMatchObject({ situacao: 'PODE_RECEBER_GRAU', porTreinos: true, treinosRestantes: 0 })
  })

  it('grau usa os meses do grau; faixa usa os meses da faixa', () => {
    const r = regra(80, 12, 4)
    const grau = calcular(aluno('AZUL', 1, menosMeses(5), true), r, 0, HOJE)
    expect(grau).toMatchObject({ situacao: 'PODE_RECEBER_GRAU', mesesMinimos: 4, porTreinos: false })
    const faixa = calcular(aluno('AZUL', 4, menosMeses(5), true), r, 0, HOJE)
    expect(faixa).toMatchObject({ situacao: 'AGUARDANDO_TEMPO', mesesMinimos: 12, mesesRestantes: 7 })
  })

  it('meses zerados: só os treinos contam', () => {
    const r = regra(40, 0, 0)
    const falta = calcular(aluno('BRANCA', 1, menosMeses(10), true), r, 30, HOJE)
    expect(falta).toMatchObject({
      situacao: 'AGUARDANDO_TEMPO',
      porTreinos: true,
      treinosRestantes: 10,
      mesesRestantes: null,
      dataPrevista: null,
      percentual: 75,
    })
    const pronto = calcular(aluno('BRANCA', 1, somarDias(HOJE, -3), true), r, 40, HOJE)
    expect(pronto).toMatchObject({ situacao: 'PODE_RECEBER_GRAU', treinosRestantes: 0 })
    const exame = calcular(aluno('BRANCA', 4, somarDias(HOJE, -3), true), r, 41, HOJE)
    expect(exame.situacao).toBe('APTO_EXAME_FAIXA')
  })

  it('faixa preta com todos os graus é a última etapa', () => {
    const s = calcular(aluno('PRETA', 6, '2010-01-01', true), regra(120, 12), 500, HOJE)
    expect(s).toMatchObject({ situacao: 'AGUARDANDO_TEMPO', proximaFaixa: null, proximoGrau: null, percentual: 0, mesesRestantes: null })
  })
})

const plano = (id: number, nome: string, tipo: 'MENSALIDADE' | 'BOLSISTA', ...faixas: Faixa[]): PlanoFaixa => ({
  id,
  nome,
  tipo,
  ativo: true,
  faixas,
})

describe('escolherPlanos (port do EscolhaPlanoFaixaTest)', () => {
  it('um plano na faixa: ele é escolhido', () => {
    const branca = plano(1, 'Faixa Branca', 'MENSALIDADE', 'BRANCA')
    const azul = plano(2, 'Faixa Azul', 'MENSALIDADE', 'AZUL')
    expect(escolherPlanos(branca, 'AZUL', [azul])).toEqual([azul])
    expect(escolherPlanos(null, 'AZUL', [azul])).toEqual([azul])
  })

  it('plano atual que cobre a nova faixa é mantido', () => {
    const brancaAzul = plano(1, 'Branca / Azul', 'MENSALIDADE', 'BRANCA', 'AZUL')
    const azul = plano(2, 'Faixa Azul', 'MENSALIDADE', 'AZUL')
    expect(escolherPlanos(brancaAzul, 'AZUL', [brancaAzul, azul])).toEqual([brancaAzul])
  })

  it('vários planos na faixa: prefere os do mesmo tipo', () => {
    const branca = plano(1, 'Faixa Branca', 'MENSALIDADE', 'BRANCA')
    const azul = plano(2, 'Faixa Azul', 'MENSALIDADE', 'AZUL')
    const azulBolsa = plano(3, 'Azul bolsista', 'BOLSISTA', 'AZUL')
    expect(escolherPlanos(branca, 'AZUL', [azul, azulBolsa])).toEqual([azul])
  })

  it('vários planos do mesmo tipo ficam para escolha manual', () => {
    const branca = plano(1, 'Faixa Branca', 'MENSALIDADE', 'BRANCA')
    const lista = [plano(2, 'Azul 2x', 'MENSALIDADE', 'AZUL'), plano(3, 'Azul livre', 'MENSALIDADE', 'AZUL')]
    expect(escolherPlanos(branca, 'AZUL', lista)).toHaveLength(2)
  })
})
