import type { Turma } from '@angrafight/shared'
import { useState, type FormEvent } from 'react'
import { api, comoErro, mensagemDeErro } from '../../lib/api'
import { DIAS, faixaHorario } from '../../lib/turmas'
import { Cabecalho, CardTopo, Erro, Modal, Spinner, useCarregar } from '../../components/ui'
import GradeSemanal from '../../components/GradeSemanal'
import Icon from '../../components/Icon'

interface HorarioForm {
  id?: number | null
  diaSemana: number
  inicio: string
  fim: string
}

interface FormTurma {
  id?: number
  nome: string
  professor: string
  descricao: string
  ativo: boolean
  horarios: HorarioForm[]
}

const NOVA: FormTurma = { nome: '', professor: '', descricao: '', ativo: true, horarios: [] }
const curto = (n: number) => DIAS.find((d) => d.n === n)?.curto

export default function Turmas() {
  const { dados, erro, carregando, recarregar } = useCarregar(() => api.get<Turma[]>('/api/turmas'), [], 'turmas')
  const [editando, setEditando] = useState<FormTurma | null>(null)
  const [erroForm, setErroForm] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  function abrir(t: Turma | null) {
    setErroForm(null)
    setEditando(t ? {
      ...t, professor: t.professor || '', descricao: t.descricao || '',
      horarios: t.horarios.map((h) => ({ ...h, inicio: h.inicio.slice(0, 5), fim: h.fim.slice(0, 5) })),
    } : { ...NOVA, horarios: [{ diaSemana: 1, inicio: '19:00', fim: '20:30' }] })
  }

  const setHorario = (i: number, campo: keyof HorarioForm, valor: string) => setEditando((e) => e && ({
    ...e, horarios: e.horarios.map((h, j) => (j === i ? { ...h, [campo]: campo === 'diaSemana' ? Number(valor) : valor } : h)),
  }))

  function adicionarHorario() {
    setEditando((e) => {
      if (!e) return e
      const ultimo = e.horarios[e.horarios.length - 1]
      const novo: HorarioForm = ultimo ? { diaSemana: Math.min(7, ultimo.diaSemana + 1), inicio: ultimo.inicio, fim: ultimo.fim } : { diaSemana: 1, inicio: '19:00', fim: '20:30' }
      return { ...e, horarios: [...e.horarios, novo] }
    })
  }

  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (!editando) return
    setSalvando(true); setErroForm(null)
    try {
      await (editando.id ? api.put<Turma>(`/api/turmas/${editando.id}`, editando) : api.post<Turma>('/api/turmas', editando))
      setEditando(null)
      recarregar()
    } catch (e) {
      const err = comoErro(e)
      setErroForm(err.message)
    } finally {
      setSalvando(false)
    }
  }

  async function remover(t: Turma) {
    const msg = t.presencas > 0
      ? `"${t.nome}" já tem presenças registradas e será apenas desativada (o histórico fica). Continuar?`
      : `Excluir a turma "${t.nome}"?`
    if (!window.confirm(msg)) return
    try { await api.del(`/api/turmas/${t.id}`); recarregar() } catch (e) { alert(mensagemDeErro(e)) }
  }

  return (
    <>
      <Cabecalho titulo="Turmas e horários" sub="Cada turma tem a sua grade semanal e o professor. A chamada é feita por turma, e os alunos veem esta grade no portal.">
        <button className="btn btn-primario" onClick={() => abrir(null)}><Icon nome="mais" /> Nova turma</button>
      </Cabecalho>
      <Erro erro={erro} />
      <div className="card" style={{ padding: 0 }}>
        {carregando && !dados ? <div className="carregando">Carregando…</div> : !dados?.length ? <div className="vazio">Nenhuma turma. Cadastre as turmas (ex.: Infantil, Adulto) para fazer a chamada.</div> : (
          <table className="tabela">
            <thead><tr><th>Turma</th><th>Professor</th><th>Horários</th><th className="num">Presenças</th><th>Situação</th><th /></tr></thead>
            <tbody>
              {dados.map((t) => (
                <tr key={t.id}>
                  <td data-label="Turma"><strong>{t.nome}</strong>{t.descricao && <><br /><small className="muted">{t.descricao}</small></>}</td>
                  <td data-label="Professor">{t.professor || <span className="muted">—</span>}</td>
                  <td data-label="Horários">
                    {t.horarios.length ? (
                      <span className="horarios-chips">
                        {t.horarios.map((h) => <span key={h.id} className="selo neutro">{curto(h.diaSemana)} {faixaHorario(h)}</span>)}
                      </span>
                    ) : <span className="muted">Sem horário fixo</span>}
                  </td>
                  <td data-label="Presenças" className="num">{t.presencas}</td>
                  <td data-label="Situação">{t.ativo ? <span className="selo ok">Ativa</span> : <span className="selo neutro">Inativa</span>}</td>
                  <td className="acoes-linha">
                    <button className="btn btn-texto btn-pequeno" onClick={() => abrir(t)}>Editar</button>
                    <button className="btn btn-texto btn-pequeno" onClick={() => remover(t)}>Excluir</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {dados?.some((t) => t.ativo && t.horarios.length) && (
        <div className="card">
          <CardTopo rotulo="Grade" titulo="Semana" meta="como o aluno vê no portal" />
          <GradeSemanal turmas={dados} />
        </div>
      )}

      {editando && (
        <Modal titulo={editando.id ? 'Editar turma' : 'Nova turma'} onFechar={() => setEditando(null)}>
          <form onSubmit={salvar} style={{ display: 'grid', gap: 14 }}>
            <Erro erro={erroForm} />
            <div className="campo">
              <label htmlFor="tn">Nome *</label>
              <input id="tn" required maxLength={80} placeholder="Ex.: Adulto, Infantil" value={editando.nome} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} />
            </div>
            <div className="campo">
              <label htmlFor="tp">Professor</label>
              <input id="tp" maxLength={120} value={editando.professor} onChange={(e) => setEditando({ ...editando, professor: e.target.value })} />
            </div>
            <div className="campo">
              <label htmlFor="td">Descrição</label>
              <input id="td" maxLength={255} placeholder="Ex.: 4 a 12 anos" value={editando.descricao} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })} />
            </div>
            <fieldset className="campo" style={{ border: 0, padding: 0, margin: 0, gap: 10 }}>
              <legend className="rotulo-campo" style={{ marginBottom: 8 }}>Horários na semana</legend>
              {editando.horarios.map((h, i) => (
                <div className="horario-linha" key={h.id ?? `n${i}`}>
                  <div className="campo">
                    {i === 0 && <label htmlFor={`hd${i}`}>Dia</label>}
                    <select id={`hd${i}`} aria-label="Dia da semana" value={h.diaSemana} onChange={(e) => setHorario(i, 'diaSemana', e.target.value)}>
                      {DIAS.map((d) => <option key={d.n} value={d.n}>{d.nome}</option>)}
                    </select>
                  </div>
                  <div className="campo">
                    {i === 0 && <label htmlFor={`hi${i}`}>Início</label>}
                    <input id={`hi${i}`} aria-label="Início" type="time" required value={h.inicio} onChange={(e) => setHorario(i, 'inicio', e.target.value)} />
                  </div>
                  <div className="campo">
                    {i === 0 && <label htmlFor={`hf${i}`}>Fim</label>}
                    <input id={`hf${i}`} aria-label="Fim" type="time" required value={h.fim} onChange={(e) => setHorario(i, 'fim', e.target.value)} />
                  </div>
                  <button type="button" className="btn btn-icone" aria-label="Remover horário"
                    onClick={() => setEditando({ ...editando, horarios: editando.horarios.filter((_, j) => j !== i) })}>
                    <Icon nome="fechar" />
                  </button>
                </div>
              ))}
              <div>
                <button type="button" className="btn btn-secundario btn-pequeno" onClick={adicionarHorario}><Icon nome="mais" /> Adicionar horário</button>
              </div>
              <span className="ajuda">Sem horário a turma continua disponível na chamada (treino extra), mas não aparece na grade.</span>
            </fieldset>
            {editando.id && (
              <label className="checkbox">
                <input type="checkbox" checked={editando.ativo} onChange={(e) => setEditando({ ...editando, ativo: e.target.checked })} />
                <span>Turma ativa</span>
              </label>
            )}
            <div className="linha" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secundario" onClick={() => setEditando(null)}>Cancelar</button>
              <button className="btn btn-primario" disabled={salvando}>{salvando ? <Spinner /> : 'Salvar'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
