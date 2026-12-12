import type { TurmaPortal } from '@angrafight/shared'
import { api } from '../../lib/api'
import { faixaHorario, nomeDia } from '../../lib/turmas'
import { Cabecalho, Erro, useCarregar } from '../../components/ui'
import GradeSemanal from '../../components/GradeSemanal'

export default function TurmasHorarios() {
  const { dados, erro, carregando } = useCarregar(() => api.get<TurmaPortal[]>('/api/aluno/turmas'), [], 'aluno:turmas')

  return (
    <>
      <Cabecalho secao="Área do aluno" titulo="Turmas e horários" sub="Dias, horários e professor de cada turma da academia." />
      <Erro erro={erro} />
      {carregando && !dados ? <div className="carregando">Carregando…</div> : !dados?.length ? (
        <div className="card vazio">A academia ainda não publicou a grade de horários.</div>
      ) : (
        <>
          <div className="card">
            <h2>Semana</h2>
            <GradeSemanal turmas={dados} />
          </div>
          <div className="card" style={{ padding: 0 }}>
            <table className="tabela">
              <thead><tr><th>Turma</th><th>Professor</th><th>Dias e horários</th></tr></thead>
              <tbody>
                {dados.map((t) => (
                  <tr key={t.id}>
                    <td data-label="Turma"><strong>{t.nome}</strong>{t.descricao && <><br /><small className="muted">{t.descricao}</small></>}</td>
                    <td data-label="Professor">{t.professor || <span className="muted">—</span>}</td>
                    <td data-label="Dias e horários">
                      {t.horarios.length ? (
                        <span className="lista-horarios">
                          {t.horarios.map((h) => <span key={h.id}>{nomeDia(h.diaSemana)} <span className="muted">{faixaHorario(h)}</span></span>)}
                        </span>
                      ) : <span className="muted">Horário a combinar</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )
}
