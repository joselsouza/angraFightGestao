import type { SituacaoGraduacao, StatusGraduacao } from '@angrafight/shared'
import { Link } from 'react-router-dom'
import { data as fmtData, nomeFaixa } from '../lib/format'

/** Status de graduação; `previa` marca a projeção da chamada ainda não salva. */
export type StatusBarra = StatusGraduacao & { previa?: number }

export const SITUACOES: Record<SituacaoGraduacao, { rotulo: string; selo: string }> = {
  PODE_RECEBER_GRAU: { rotulo: 'Pode receber grau', selo: 'ok' },
  APTO_EXAME_FAIXA: { rotulo: 'Apto para exame de faixa', selo: 'ok' },
  EXAME_AGENDADO: { rotulo: 'Exame agendado', selo: 'escuro' },
  EM_CONFERENCIA: { rotulo: 'Em conferência', selo: 'alerta' },
  AGUARDANDO_TEMPO: { rotulo: 'Aguardando tempo', selo: 'neutro' },
}

export function nomeEtapa(status: StatusBarra | null | undefined): string | null {
  if (!status?.proximaFaixa) return null
  return status.proximoGrau ? `${status.proximoGrau}º grau` : `faixa ${nomeFaixa(status.proximaFaixa)}`
}

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`

function prazo(status: StatusBarra): string | null {
  switch (status.situacao) {
    case 'AGUARDANDO_TEMPO':
      if (status.porTreinos) return status.treinosRestantes != null ? `faltam ${plural(status.treinosRestantes, 'treino', 'treinos')}` : null
      return status.mesesRestantes != null ? `faltam ${plural(status.mesesRestantes, 'mês', 'meses')}` : null
    case 'PODE_RECEBER_GRAU':
    case 'APTO_EXAME_FAIXA':
      return status.porTreinos ? 'treinos cumpridos' : 'tempo cumprido'
    case 'EXAME_AGENDADO':
      return `exame em ${fmtData(status.dataExame)}`
    case 'EM_CONFERENCIA':
      return 'em conferência'
    default:
      return null
  }
}

export function textoEtapa(status: StatusBarra): string {
  const etapa = nomeEtapa(status)
  if (!etapa) return 'Graduação máxima'
  return [`Próxima etapa: ${etapa}`, prazo(status)].filter(Boolean).join(' · ')
}

export const textoTreinos = (n: number): string => `${plural(n, 'treino', 'treinos')} desde a última graduação`

const treinosDe = (status: StatusBarra): number => status.presencasDesdeUltimaGraduacao ?? status.presencas ?? 0

export function projetar<S extends StatusBarra | null | undefined>(status: S, dataTreino: string, delta: number): S {
  if (!status || !delta || !status.contandoDesde || dataTreino < status.contandoDesde) return status
  const treinos = Math.max(0, treinosDe(status) + delta)
  const previa = { ...status, presencas: treinos, presencasDesdeUltimaGraduacao: treinos, previa: delta }
  if (!status.porTreinos || !status.proximaFaixa || status.situacao === 'EM_CONFERENCIA') return previa

  const minimo = status.presencasMinimas
  const restantes = Math.max(0, minimo - treinos)
  const pronto = restantes === 0
  const situacao: SituacaoGraduacao = !pronto ? 'AGUARDANDO_TEMPO'
    : status.proximoGrau ? 'PODE_RECEBER_GRAU'
      : status.dataExame ? 'EXAME_AGENDADO' : 'APTO_EXAME_FAIXA'
  return {
    ...previa,
    treinosRestantes: restantes, situacao, apto: pronto,
    percentual: minimo ? Math.floor(Math.min(1, treinos / minimo) * 100) : 100,
  }
}

export default function BarraGraduacao({ status, compacta = false }: { status: StatusBarra | null | undefined; compacta?: boolean }) {
  if (!status) return null
  const situacao = SITUACOES[status.situacao] as { rotulo: string; selo: string } | undefined
  const conferencia = status.situacao === 'EM_CONFERENCIA'
  const tempo = Math.max(0, Math.min(100, status.percentual ?? 0))
  const cheia = tempo >= 100 && !conferencia ? ' cheia' : ''
  const treinos = treinosDe(status)
  const destacar = situacao && status.situacao !== 'AGUARDANDO_TEMPO'

  if (compacta) {
    return (
      <span className="grad-compacta"
        title={`${status.porTreinos ? `${treinos}/${status.presencasMinimas} treinos` : `${status.meses}/${status.mesesMinimos} meses`}${status.contandoDesde ? ` desde ${fmtData(status.contandoDesde)}` : ''}`}>
        <span className="grad-etapa">
          <span className={`barra${cheia}${status.porTreinos && status.previa ? ' previa' : ''}`}><span style={{ width: `${tempo}%` }} /></span>
          <small>{textoEtapa(status)}</small>
          {destacar && situacao && <span className={`selo ${situacao.selo}`}>{situacao.rotulo}</span>}
        </span>
        <small className={`grad-treinos${status.previa ? ' previa' : ''}`}>{textoTreinos(treinos)}</small>
      </span>
    )
  }

  return (
    <div className="grad-completa">
      <div className="grad-linha">
        <span className="rotulo-campo">{status.porTreinos ? 'Treinos' : 'Tempo'}</span>
        <span className={`barra${cheia}`}><span style={{ width: `${tempo}%` }} /></span>
        <strong>{conferencia ? '—' : status.porTreinos ? `${treinos}/${status.presencasMinimas}` : `${status.meses}/${status.mesesMinimos} meses`}</strong>
      </div>
      <p style={{ margin: 0 }}>
        <b>{textoEtapa(status)}</b>
        {status.situacao === 'AGUARDANDO_TEMPO' && status.dataPrevista && <span className="muted"> (previsão {fmtData(status.dataPrevista)})</span>}
        {destacar && situacao && <> <span className={`selo ${situacao.selo}`}>{situacao.rotulo}</span></>}
      </p>
      {!status.porTreinos && (
        <div className="grad-linha">
          <span className="rotulo-campo">Treinos</span>
          <span className="muted">{textoTreinos(treinos)}{status.contandoDesde ? ` (${fmtData(status.contandoDesde)})` : ''}</span>
          <span />
        </div>
      )}
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        {conferencia
          ? <>Confira faixa, grau e data da última graduação em <Link to="/graduacao/conferencia">Conferência de cadastros</Link>.</>
          : destacar
            ? <>Registre em <Link to="/graduacao/proximas">Próximas graduações</Link>.</>
            : status.porTreinos
              ? <>Sem tempo mínimo nesta faixa: a próxima etapa depende dos treinos desde {fmtData(status.contandoDesde)}.</>
              : <>A frequência é só informativa: a próxima etapa depende do tempo na graduação atual.</>}
      </p>
    </div>
  )
}
