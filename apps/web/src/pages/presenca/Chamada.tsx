import type { Aluno, Presenca, StatusGraduacao, SalvarPresencaResponse } from '@angrafight/shared'
import { useEffect, useMemo, useState } from 'react'
import { api, qs, comoErro } from '../../lib/api'
import { data as fmtData, hojeISO } from '../../lib/format'
import { faixaHorario } from '../../lib/turmas'
import { Avatar, Cabecalho, Erro, Faixa, Spinner, useCarregar } from '../../components/ui'
import { useAvisoSaida } from '../../components/useAvisoSaida'
import SeletorTurma, { useTurmaDaChamada } from '../../components/SeletorTurma'
import Icon from '../../components/Icon'
import BarraGraduacao, { projetar } from '../../components/BarraGraduacao'

const iguais = <T,>(a: Set<T>, b: Set<T>): boolean => a.size === b.size && [...a].every((x) => b.has(x))

export default function Chamada() {
  const [data, setData] = useState(hojeISO())
  const [busca, setBusca] = useState('')
  const [selecionados, setSelecionados] = useState(new Set<number>())
  const [salvando, setSalvando] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [erroAcao, setErroAcao] = useState<string | null>(null)
  const sel = useTurmaDaChamada(data)
  const { turmaId } = sel

  const { dados, erro, carregando, recarregar } = useCarregar(async () => {
    const [alunos, presencas, graduacao] = await Promise.all([
      api.get<Aluno[]>('/api/alunos?ativo=true'),
      api.get<Presenca[]>(`/api/presencas${qs({ inicio: data, fim: data })}`),
      api.get<StatusGraduacao[]>('/api/graduacao/status?somenteAptos=false').catch(() => []),
    ])
    return { alunos, presencas, graduacao: new Map(graduacao.map((g) => [g.alunoId, g])) }
  }, [data])

  const daTurma = useMemo(() => new Map((dados?.presencas || [])
    .filter((p) => turmaId && p.turmaId === turmaId).map((p) => [p.alunoId, p])), [dados, turmaId])
  const outrasTurmas = useMemo(() => {
    const m = new Map<number, string[]>()
    ;(dados?.presencas || []).filter((p) => p.turmaId !== turmaId).forEach((p) => {
      m.set(p.alunoId, [...(m.get(p.alunoId) || []), p.turmaNome || 'sem turma'])
    })
    return m
  }, [dados, turmaId])

  const idsSalvos = [...daTurma.keys()].sort((x, y) => x - y).join(',')
  const chaveSalvos = `${data}|${turmaId ?? ''}|${idsSalvos}`
  const salvos = useMemo(() => {
    const ids = chaveSalvos.split('|')[2]
    return new Set(ids ? ids.split(',').map(Number) : [])
  }, [chaveSalvos])
  useEffect(() => {
    setSelecionados(new Set(salvos))
  }, [salvos])

  const alterado = dados ? !iguais(salvos, selecionados) : false
  useAvisoSaida(alterado)

  function alternar(id: number) {
    setMsg(null)
    setSelecionados((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  const podeDescartar = () => !alterado || window.confirm('Há alterações não salvas nesta chamada. Descartar?')

  function trocarData(nova: string) {
    if (!nova || !podeDescartar()) return
    setMsg(null)
    setData(nova)
  }

  function trocarTurma(v: string) {
    if (!podeDescartar()) return
    setMsg(null)
    sel.setValor(v)
  }

  async function salvar() {
    setSalvando(true); setErroAcao(null); setMsg(null)
    try {
      const r = await api.post<SalvarPresencaResponse>('/api/presencas/salvar', {
        data,
        turmaId,
        horarioId: sel.horarioId,
        removerAusentes: true,
        itens: [...selecionados].map((alunoId) => ({ alunoId, origem: 'MANUAL' as const })),
      })
      setMsg(`Presença salva: ${r.totalNoDia} aluno(s) presente(s) na turma ${r.turmaNome} em ${fmtData(r.data)}.`)
      await recarregar()
    } catch (e) {
      const err = comoErro(e)
      setErroAcao(err.message)
    } finally {
      setSalvando(false)
    }
  }

  const termo = busca.trim().toLowerCase()
  const alunos = (dados?.alunos || []).filter((a) => !termo || a.nome.toLowerCase().includes(termo))
  const pronto = dados && turmaId

  return (
    <>
      <Cabecalho titulo="Chamada manual" />
      <div className="filtros">
        <div className="campo">
          <label htmlFor="dt">Data do treino</label>
          <input id="dt" className="input" type="date" value={data} max={hojeISO()} onChange={(e) => trocarData(e.target.value)} />
        </div>
        <SeletorTurma turmas={sel.turmas} data={data} valor={sel.valor} onChange={trocarTurma} />
        <div className="campo" style={{ maxWidth: 'none' }}>
          <label htmlFor="bu">Buscar</label>
          <input id="bu" className="input" placeholder="Nome do aluno" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>
      <Erro erro={erro || sel.erro || erroAcao} />
      {msg && <div className="alerta-box ok">{msg}</div>}
      {pronto && <p className="muted">Toque nos alunos presentes nesta turma e depois em <b>Salvar presença</b>. Sem salvar, a presença não é registrada. Cada aluno mostra a próxima etapa da graduação e os treinos desde a última (em negrito = conta a presença ainda não salva); duas turmas no mesmo dia contam como 1 treino.</p>}
      {dados && sel.turmas && !turmaId && sel.turmas.length > 0 && <div className="card vazio">Escolha a turma da chamada.</div>}

      {carregando && !dados ? <div className="carregando">Carregando…</div> : pronto && (
        <div className="chamada">
          {alunos.map((a) => {
            const marcado = selecionados.has(a.id)
            const salvo = daTurma.get(a.id)
            const outras = outrasTurmas.get(a.id)
            const delta = outras ? 0 : (marcado ? 1 : 0) - (salvo ? 1 : 0)
            return (
              <button key={a.id} className={marcado ? 'presente' : ''} onClick={() => alternar(a.id)} aria-pressed={marcado}>
                <Avatar nome={a.nome} foto={a.foto} />
                <span style={{ minWidth: 0 }}>
                  <strong style={{ display: 'block', fontWeight: 500, marginBottom: 4 }}>{a.nome}</strong>
                  <Faixa faixa={a.faixa} graus={a.graus} />
                  <BarraGraduacao compacta status={projetar(dados.graduacao.get(a.id), data, delta)} />
                  {salvo?.origem === 'RECONHECIMENTO_FACIAL' && <small className="muted" style={{ display: 'block' }}>salva via reconhecimento facial</small>}
                  {outras && <small className="muted" style={{ display: 'block' }}>também presente hoje: {outras.join(', ')}</small>}
                </span>
                <span className="marca" aria-hidden="true"><Icon nome="check" /></span>
              </button>
            )
          })}
        </div>
      )}

      {pronto && (
        <div className={`barra-salvar ${alterado ? 'pendente' : ''}`}>
          <span>
            <strong>{selecionados.size}</strong> de {dados.alunos.length} presente(s)
            <small className="muted"> · {sel.turma?.nome}{sel.horario ? ` ${faixaHorario(sel.horario)}` : ''}</small>
            {alterado ? <span className="selo alerta" style={{ marginLeft: 8 }}>Não salvo</span> : <span className="selo ok" style={{ marginLeft: 8 }}>Salvo</span>}
          </span>
          <button className="btn btn-primario" onClick={salvar} disabled={!alterado || salvando}>
            {salvando ? <Spinner /> : 'Salvar presença'}
          </button>
        </div>
      )}
    </>
  )
}
