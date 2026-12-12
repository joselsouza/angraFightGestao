import { grausMaximos, proximaFaixa as proxima, type Faixa, type TipoPlano } from '@angrafight/shared'
import { mesesEntre, somarMeses, type LocalDate } from '../../lib/data.js'

export const SITUACOES = [
  'AGUARDANDO_TEMPO',
  'PODE_RECEBER_GRAU',
  'APTO_EXAME_FAIXA',
  'EXAME_AGENDADO',
  'EM_CONFERENCIA',
] as const
export type SituacaoGraduacao = (typeof SITUACOES)[number]

/** Os campos do aluno que entram no cálculo. */
export interface AlunoGraduacao {
  id: number
  nome: string
  foto: string | null
  faixa: Faixa
  graus: number
  dataInicio: LocalDate
  dataUltimaGraduacao: LocalDate | null
  graduacaoConferida: boolean
  dataExameFaixa: LocalDate | null
}

export interface Regra {
  presencasMinimas: number
  mesesMinimos: number
  mesesMinimosGrau: number
}

export interface StatusGraduacao {
  alunoId: number
  nome: string
  foto: string | null
  faixa: Faixa
  graus: number
  contandoDesde: LocalDate | null
  presencas: number
  presencasMinimas: number
  meses: number
  mesesMinimos: number
  percentual: number
  apto: boolean
  sugestaoFaixa: Faixa | null
  sugestaoGraus: number | null
  situacao: SituacaoGraduacao
  proximaFaixa: Faixa | null
  proximoGrau: number | null
  mesesRestantes: number | null
  dataPrevista: LocalDate | null
  presencasDesdeUltimaGraduacao: number
  dataExame: LocalDate | null
  porTreinos: boolean
  treinosRestantes: number | null
}

/** Início da contagem: última graduação; sem ela, só a branca sem grau conta desde a matrícula. */
export function inicioPeriodoGraduacao(a: Pick<AlunoGraduacao, 'dataUltimaGraduacao' | 'faixa' | 'graus' | 'dataInicio'>) {
  if (a.dataUltimaGraduacao) return a.dataUltimaGraduacao
  return a.faixa === 'BRANCA' && a.graus === 0 ? a.dataInicio : null
}

export function somentePorTreinos(r: Regra): boolean {
  return r.mesesMinimos === 0 && r.mesesMinimosGrau === 0
}

interface Etapa {
  minPresencas: number
  minMeses: number
  porTreinos: boolean
  proximaFaixa: Faixa | null
  proximoGrau: number | null
}

/** Situação de graduação do aluno (GraduacaoService.calcular do Java). */
export function calcular(a: AlunoGraduacao, regra: Regra | null, presencasNoPeriodo: number, hoje: LocalDate): StatusGraduacao {
  const minPresencas = regra ? regra.presencasMinimas : 0
  const temGrauAReceber = a.graus < grausMaximos(a.faixa)
  const porTreinos = regra === null || somentePorTreinos(regra)
  const minMeses = porTreinos ? 0 : temGrauAReceber ? regra!.mesesMinimosGrau : regra!.mesesMinimos
  const desde = inicioPeriodoGraduacao(a)
  const presencasPeriodo = desde === null ? 0 : presencasNoPeriodo

  const ultimaEtapa = !temGrauAReceber && a.faixa === 'PRETA'
  const proximaFaixa = ultimaEtapa ? null : temGrauAReceber ? a.faixa : proxima(a.faixa)
  const proximoGrau = ultimaEtapa ? null : temGrauAReceber ? a.graus + 1 : 0
  const etapa: Etapa = { minPresencas, minMeses, porTreinos, proximaFaixa, proximoGrau }

  if (!a.graduacaoConferida || desde === null) {
    return montar(a, desde, presencasPeriodo, 0, etapa, 'EM_CONFERENCIA', null, null, null)
  }

  const meses = Math.max(0, mesesEntre(desde, hoje))
  const mesesRestantes = ultimaEtapa || porTreinos ? null : Math.max(0, minMeses - meses)
  const dataPrevista = ultimaEtapa || porTreinos ? null : somarMeses(desde, minMeses)
  const treinosRestantes = ultimaEtapa || !porTreinos ? null : Math.max(0, minPresencas - presencasPeriodo)
  const requisitoCumprido = !ultimaEtapa && (porTreinos ? presencasPeriodo >= minPresencas : meses >= minMeses)

  let situacao: SituacaoGraduacao
  if (!requisitoCumprido) situacao = 'AGUARDANDO_TEMPO'
  else if (temGrauAReceber) situacao = 'PODE_RECEBER_GRAU'
  else if (a.dataExameFaixa !== null) situacao = 'EXAME_AGENDADO'
  else situacao = 'APTO_EXAME_FAIXA'
  return montar(a, desde, presencasPeriodo, meses, etapa, situacao, mesesRestantes, dataPrevista, treinosRestantes)
}

function montar(
  a: AlunoGraduacao,
  desde: LocalDate | null,
  presencasPeriodo: number,
  meses: number,
  e: Etapa,
  situacao: SituacaoGraduacao,
  mesesRestantes: number | null,
  dataPrevista: LocalDate | null,
  treinosRestantes: number | null,
): StatusGraduacao {
  const emConferencia = situacao === 'EM_CONFERENCIA'
  const apto = situacao === 'PODE_RECEBER_GRAU' || situacao === 'APTO_EXAME_FAIXA' || situacao === 'EXAME_AGENDADO'
  const feito = e.porTreinos ? presencasPeriodo : meses
  const minimo = e.porTreinos ? e.minPresencas : e.minMeses
  const percentual =
    emConferencia || e.proximaFaixa === null ? 0 : minimo === 0 ? 100 : Math.floor(Math.min(1, feito / minimo) * 100)
  return {
    alunoId: a.id,
    nome: a.nome,
    foto: a.foto,
    faixa: a.faixa,
    graus: a.graus,
    contandoDesde: desde,
    presencas: presencasPeriodo,
    presencasMinimas: e.minPresencas,
    meses,
    mesesMinimos: e.minMeses,
    percentual,
    apto,
    sugestaoFaixa: e.proximaFaixa,
    sugestaoGraus: e.proximoGrau,
    situacao,
    proximaFaixa: e.proximaFaixa,
    proximoGrau: e.proximoGrau,
    mesesRestantes,
    dataPrevista,
    presencasDesdeUltimaGraduacao: presencasPeriodo,
    dataExame: a.dataExameFaixa,
    porTreinos: e.porTreinos,
    treinosRestantes,
  }
}

/** Ordem da lista: aptos primeiro, depois maior percentual, depois nome (String.compareTo). */
export function ordenarStatus(lista: StatusGraduacao[]): StatusGraduacao[] {
  return [...lista].sort(
    (x, y) =>
      Number(y.apto) - Number(x.apto) || y.percentual - x.percentual || (x.nome < y.nome ? -1 : x.nome > y.nome ? 1 : 0),
  )
}

export interface PlanoFaixa {
  id: number
  nome: string
  tipo: TipoPlano
  ativo: boolean
  faixas: Faixa[]
}

/**
 * Planos candidatos para a nova faixa: o atual, se cobre a faixa; senão os ativos da faixa do
 * mesmo tipo do atual; senão todos os ativos da faixa.
 */
export function escolherPlanos(atual: PlanoFaixa | null, novaFaixa: Faixa, ativosDaFaixa: PlanoFaixa[]): PlanoFaixa[] {
  if (atual && atual.ativo && atual.faixas.includes(novaFaixa)) return [atual]
  if (atual) {
    const mesmoTipo = ativosDaFaixa.filter((p) => p.tipo === atual.tipo)
    if (mesmoTipo.length) return mesmoTipo
  }
  return ativosDaFaixa
}
