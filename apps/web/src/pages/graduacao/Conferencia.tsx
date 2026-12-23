import type { Aluno, Faixa as TipoFaixa } from '@angrafight/shared'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, comoErro } from '../../lib/api'
import { FAIXAS, exigeDataGraduacao, grausMaximos, hojeISO, nomeFaixa } from '../../lib/format'
import { Cabecalho, Erro, Faixa, Pessoa, Spinner, useCarregar } from '../../components/ui'

function LinhaConferencia({ aluno, onConferido }: { aluno: Aluno; onConferido: (a: Aluno) => void }) {
  const [form, setForm] = useState({
    faixa: aluno.faixa, graus: aluno.graus, dataUltimaGraduacao: aluno.dataUltimaGraduacao || '',
  })
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const exigeData = exigeDataGraduacao(form.faixa, form.graus)
  const id = `conf-${aluno.id}`

  async function conferir(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (exigeData && !form.dataUltimaGraduacao) {
      setErro('Informe a data da última graduação.')
      document.getElementById(`${id}-data`)?.focus()
      return
    }
    setSalvando(true)
    try {
      await api.put<Aluno>(`/api/alunos/${aluno.id}/conferencia-graduacao`, {
        faixa: form.faixa,
        graus: Number(form.graus),
        dataUltimaGraduacao: form.dataUltimaGraduacao || null,
      })
      onConferido(aluno)
    } catch (e) {
      const err = comoErro(e)
      setErro(err.message)
      setSalvando(false)
    }
  }

  return (
    <tr>
      <td className="sem-rotulo">
        <Pessoa nome={aluno.nome} foto={aluno.foto} sub={<Link to={`/alunos/${aluno.id}`}>Abrir cadastro</Link>} />
      </td>
      <td data-label="Faixa">
        <select id={`${id}-faixa`} className="input" aria-label={`Faixa de ${aluno.nome}`} value={form.faixa}
          onChange={(e) => {
            const faixa = e.target.value as TipoFaixa
            setForm((f) => ({ ...f, faixa, graus: Math.min(Number(f.graus), grausMaximos(faixa)) }))
          }}>
          {FAIXAS.map((x) => <option key={x} value={x}>{nomeFaixa(x)}</option>)}
        </select>
      </td>
      <td data-label="Grau">
        <select className="input" aria-label={`Grau de ${aluno.nome}`} value={form.graus}
          onChange={(e) => setForm((f) => ({ ...f, graus: Number(e.target.value) }))}>
          {Array.from({ length: grausMaximos(form.faixa) + 1 }, (_, i) => <option key={i} value={i}>{i}</option>)}
        </select>
      </td>
      <td data-label="Última graduação">
        <input id={`${id}-data`} type="date" className="input" max={hojeISO()} required={exigeData}
          aria-label={`Data da última graduação de ${aluno.nome}`}
          value={form.dataUltimaGraduacao} onChange={(e) => setForm((f) => ({ ...f, dataUltimaGraduacao: e.target.value }))} />
        {!exigeData && !form.dataUltimaGraduacao && <small className="muted" style={{ display: 'block' }}>Opcional na branca 0 grau</small>}
        {erro && <small style={{ display: 'block', color: 'var(--erro)' }}>{erro}</small>}
      </td>
      <td data-label="Graduação"><Faixa faixa={form.faixa} graus={Number(form.graus)} /></td>
      <td className="acoes-linha">
        <button type="button" className="btn btn-primario btn-pequeno" onClick={conferir} disabled={salvando}>
          {salvando ? <Spinner /> : 'Conferido'}
        </button>
      </td>
    </tr>
  )
}

export default function Conferencia() {
  const [busca, setBusca] = useState('')
  const [conferidos, setConferidos] = useState(() => new Set<number>())
  const [msg, setMsg] = useState<string | null>(null)
  const { dados, erro, carregando } = useCarregar(() => api.get<Aluno[]>('/api/alunos?ativo=true'), [], 'conferencia')

  const pendentes = (dados || []).filter((a) => !a.graduacaoConferida && !conferidos.has(a.id))
  const termo = busca.trim().toLowerCase()
  const lista = pendentes.filter((a) => !termo || a.nome.toLowerCase().includes(termo))
  const faltam = pendentes.length

  function marcar(aluno: Aluno) {
    setConferidos((s) => new Set(s).add(aluno.id))
    setMsg(`${aluno.nome}: graduação conferida.`)
  }

  return (
    <>
      <Cabecalho titulo="Conferência de cadastros"
        sub="Confira faixa, grau e data da última graduação de cada aluno. Zere a lista antes de liberar o portal aos alunos." />

      {dados && (
        faltam === 0
          ? <div className="alerta-box ok">Todos os cadastros foram conferidos. O portal já pode ser mostrado aos alunos.</div>
          : <div className="alerta-box aviso">
              <strong>{faltam}</strong> {faltam === 1 ? 'aluno ainda falta conferir' : 'alunos ainda faltam conferir'}.
            </div>
      )}
      {msg && faltam > 0 && <div className="alerta-box ok" aria-live="polite">{msg}</div>}

      {faltam > 0 && (
        <div className="filtros">
          <input className="input" placeholder="Buscar aluno" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      )}
      <Erro erro={erro} />

      {(carregando && !dados) ? <div className="card"><div className="carregando">Carregando…</div></div> : faltam > 0 && (
        <div className="card" style={{ padding: 0 }}>
          {lista.length === 0 ? <div className="vazio">Nenhum aluno encontrado.</div> : (
            <table className="tabela">
              <thead><tr><th>Aluno</th><th>Faixa</th><th>Grau</th><th>Última graduação</th><th /><th /></tr></thead>
              <tbody>
                {lista.map((a) => <LinhaConferencia key={a.id} aluno={a} onConferido={marcar} />)}
              </tbody>
            </table>
          )}
        </div>
      )}
    </>
  )
}
