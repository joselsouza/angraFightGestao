import type { Turma } from '@angrafight/shared'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, mensagemDeErro } from '../lib/api'
import { hojeISO } from '../lib/format'
import { faixaHorario, lerValorTurma, opcoesDaData, sugerirOpcao, type OpcaoTurma } from '../lib/turmas'

export function useTurmaDaChamada(data: string) {
  const [turmas, setTurmas] = useState<Turma[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [valor, setValor] = useState('')

  useEffect(() => {
    api
      .get<Turma[]>('/api/turmas')
      .then((l) => setTurmas(l.filter((t) => t.ativo)))
      .catch((e: unknown) => {
        setTurmas([])
        setErro(mensagemDeErro(e))
      })
  }, [])

  useEffect(() => {
    if (!turmas) return
    const opcoes = opcoesDaData(turmas, data)
    const valido = [...opcoes.doDia, ...opcoes.outras].some((o) => o.valor === valor)
    if (!valido) setValor(sugerirOpcao(opcoes, data, hojeISO()))
  }, [turmas, data, valor])

  const { turmaId, horarioId } = lerValorTurma(valor)
  const turma = turmas?.find((t) => t.id === turmaId) || null
  const horario = turma?.horarios.find((h) => h.id === horarioId) || null
  return { turmas, erro, valor, setValor, turmaId, horarioId, turma, horario }
}

export default function SeletorTurma({
  id = 'turma',
  turmas,
  data,
  valor,
  onChange,
}: {
  id?: string
  turmas: Turma[] | null
  data: string
  valor: string
  onChange: (valor: string) => void
}) {
  if (!turmas) {
    return (
      <div className="campo">
        <label htmlFor={id}>Turma</label>
        <select id={id} disabled><option>Carregando…</option></select>
      </div>
    )
  }
  const { doDia, outras } = opcoesDaData(turmas, data)
  if (!outras.length) {
    return (
      <div className="campo">
        <span className="rotulo-campo">Turma</span>
        <span className="ajuda">Nenhuma turma cadastrada. <Link to="/turmas">Cadastre as turmas</Link> para fazer a chamada.</span>
      </div>
    )
  }
  const rotulo = (o: OpcaoTurma) => o.turma.nome
  return (
    <div className="campo">
      <label htmlFor={id}>Turma / horário</label>
      <select id={id} value={valor} onChange={(e) => onChange(e.target.value)}>
        {!valor && <option value="">Escolha a turma</option>}
        {doDia.length > 0 && (
          <optgroup label="Horários deste dia">
            {doDia.map((o) => <option key={o.valor} value={o.valor}>{faixaHorario(o.horario)} · {rotulo(o)}</option>)}
          </optgroup>
        )}
        <optgroup label={doDia.length ? 'Fora da grade (treino extra)' : 'Sem aula na grade neste dia'}>
          {outras.map((o) => <option key={o.valor} value={o.valor}>{rotulo(o)}</option>)}
        </optgroup>
      </select>
    </div>
  )
}
