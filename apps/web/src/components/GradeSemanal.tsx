import type { TurmaPortal } from '@angrafight/shared'
import { DIAS, diaSemana, faixaHorario } from '../lib/turmas'
import { hojeISO } from '../lib/format'

export default function GradeSemanal({ turmas, mostrarVazios = false }: { turmas: (TurmaPortal & { ativo?: boolean })[]; mostrarVazios?: boolean }) {
  const hoje = diaSemana(hojeISO())
  const aulas = turmas.filter((t) => t.ativo !== false)
    .flatMap((t) => t.horarios.map((h) => ({ ...h, turma: t })))
  const dias = DIAS.map((d) => ({ ...d, aulas: aulas.filter((a) => a.diaSemana === d.n).sort((a, b) => a.inicio.localeCompare(b.inicio)) }))
    .filter((d) => mostrarVazios || d.aulas.length)
  if (!dias.length) return <div className="vazio">Nenhum horário cadastrado.</div>
  return (
    <div className="grade-semana">
      {dias.map((d) => (
        <section key={d.n} className={`grade-dia ${d.n === hoje ? 'hoje' : ''}`} aria-label={d.nome}>
          <h3>{d.nome}{d.n === hoje && <small>hoje</small>}</h3>
          {d.aulas.length ? d.aulas.map((a) => (
            <div key={a.id} className="grade-aula">
              <span className="hora">{faixaHorario(a)}</span>
              <strong>{a.turma.nome}</strong>
              {a.turma.professor && <small>Prof. {a.turma.professor.replace(/^prof(\.|essora?)?\s+/i, '')}</small>}
            </div>
          )) : <span className="vazio-dia">Sem aula</span>}
        </section>
      ))}
    </div>
  )
}
