import type { Faixa as TipoFaixa, Graduacao, SituacaoGraduacao, StatusGraduacao } from '@angrafight/shared'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, mensagemDeErro } from '../../lib/api'
import { FAIXAS, data, grausMaximos, hojeISO, nomeFaixa } from '../../lib/format'
import { Cabecalho, Erro, Faixa, Modal, Pessoa, Spinner, useCarregar } from '../../components/ui'
import { SITUACOES, nomeEtapa, textoTreinos } from '../../components/BarraGraduacao'

const FILTROS = ['PODE_RECEBER_GRAU', 'APTO_EXAME_FAIXA', 'EXAME_AGENDADO', 'EM_CONFERENCIA'] as const satisfies readonly SituacaoGraduacao[]
type Filtro = (typeof FILTROS)[number] | 'TODOS'

const VAZIO: Record<Filtro, string> = {
  PODE_RECEBER_GRAU: 'Nenhum aluno pode receber grau no momento.',
  APTO_EXAME_FAIXA: 'Nenhum aluno apto para exame de faixa.',
  EXAME_AGENDADO: 'Nenhum exame de faixa agendado.',
  EM_CONFERENCIA: 'Nenhum cadastro aguardando conferência.',
  TODOS: 'Nenhum aluno.',
}

function Botoes({ onFechar, salvando, rotulo }: { onFechar: () => void; salvando: boolean; rotulo: string }) {
  return (
    <div className="linha" style={{ justifyContent: 'flex-end' }}>
      <button type="button" className="btn btn-secundario" onClick={onFechar}>Cancelar</button>
      <button className="btn btn-primario" disabled={salvando}>{salvando ? <Spinner /> : rotulo}</button>
    </div>
  )
}

function useEnvio<T>(enviar: () => Promise<T>, onFeito: (r: T) => void) {
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function submeter(e: FormEvent) {
    e.preventDefault()
    setSalvando(true); setErro(null)
    try { onFeito(await enviar()) } catch (e) { setErro(mensagemDeErro(e)); setSalvando(false) }
  }
  return { erro, salvando, submeter }
}

function ModalGraduar({
  aluno,
  aprovacao = false,
  onFechar,
  onFeito,
}: {
  aluno: StatusGraduacao
  aprovacao?: boolean
  onFechar: () => void
  onFeito: (r: Graduacao) => void
}) {
  const [form, setForm] = useState({
    faixaNova: aluno.proximaFaixa ?? aluno.faixa,
    grausNova: aluno.proximoGrau ?? aluno.graus,
    data: aprovacao && aluno.dataExame && aluno.dataExame <= hojeISO() ? aluno.dataExame : hojeISO(),
    observacao: aprovacao ? 'Aprovado(a) no exame de faixa' : '',
  })
  const { erro, salvando, submeter } = useEnvio(() => api.post<Graduacao>('/api/graduacao', {
    alunoId: aluno.alunoId, ...form, grausNova: Number(form.grausNova), observacao: form.observacao || null,
  }), onFeito)

  return (
    <Modal titulo={aprovacao ? 'Registrar aprovação no exame' : 'Dar grau'} onFechar={onFechar}>
      <form onSubmit={submeter} style={{ display: 'grid', gap: 14 }}>
        <Erro erro={erro} />
        <Pessoa nome={aluno.nome} foto={aluno.foto} sub={textoTreinos(aluno.presencasDesdeUltimaGraduacao ?? aluno.presencas)} />
        <div className="linha"><span className="muted">Atual:</span> <Faixa faixa={aluno.faixa} graus={aluno.graus} /></div>
        {aprovacao && aluno.dataExame && <p className="muted" style={{ margin: 0, fontSize: 13 }}>Exame agendado para {data(aluno.dataExame)}.</p>}
        <div className="form-grade">
          <div className="campo">
            <label htmlFor="fn">Nova faixa</label>
            <select id="fn" value={form.faixaNova} onChange={(e) => setForm({ ...form, faixaNova: e.target.value as TipoFaixa, grausNova: Math.min(form.grausNova, grausMaximos(e.target.value)) })}>
              {FAIXAS.map((f) => <option key={f} value={f}>{nomeFaixa(f)}</option>)}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="gn">Graus</label>
            <select id="gn" value={form.grausNova} onChange={(e) => setForm({ ...form, grausNova: Number(e.target.value) })}>
              {Array.from({ length: grausMaximos(form.faixaNova) + 1 }, (_, i) => <option key={i} value={i}>{i}</option>)}
            </select>
          </div>
        </div>
        <div className="linha"><span className="muted">Nova:</span> <Faixa faixa={form.faixaNova} graus={Number(form.grausNova)} /></div>
        <div className="campo">
          <label htmlFor="dg">{aprovacao ? 'Data da aprovação' : 'Data da graduação'}</label>
          <input id="dg" type="date" required max={hojeISO()} value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} />
        </div>
        <div className="campo">
          <label htmlFor="og">Observação</label>
          <input id="og" maxLength={255} value={form.observacao} onChange={(e) => setForm({ ...form, observacao: e.target.value })} />
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>O tempo e a contagem de treinos recomeçam a partir desta data.</p>
        <Botoes onFechar={onFechar} salvando={salvando} rotulo={aprovacao ? 'Registrar aprovação' : 'Dar grau'} />
      </form>
    </Modal>
  )
}

function ModalExame({ aluno, onFechar, onFeito }: { aluno: StatusGraduacao; onFechar: () => void; onFeito: (s: StatusGraduacao) => void }) {
  const [dataExame, setDataExame] = useState(aluno.dataExame || '')
  const [desmarcar, setDesmarcar] = useState(false)
  const { erro, salvando, submeter } = useEnvio(
    () => api.put<StatusGraduacao>(`/api/graduacao/${aluno.alunoId}/exame`, { dataExame: desmarcar ? null : dataExame }), onFeito)

  return (
    <Modal titulo={aluno.dataExame ? 'Remarcar exame de faixa' : 'Agendar exame de faixa'} onFechar={onFechar}>
      <form onSubmit={submeter} style={{ display: 'grid', gap: 14 }}>
        <Erro erro={erro} />
        <Pessoa nome={aluno.nome} foto={aluno.foto} sub={`Exame para ${nomeEtapa(aluno) ?? 'a próxima faixa'}`} />
        <div className="linha"><span className="muted">Atual:</span> <Faixa faixa={aluno.faixa} graus={aluno.graus} /></div>
        <div className="campo">
          <label htmlFor="de">Data do exame</label>
          <input id="de" type="date" required={!desmarcar} value={dataExame} onChange={(e) => setDataExame(e.target.value)} />
        </div>
        <div className="linha" style={{ justifyContent: 'space-between' }}>
          {aluno.dataExame
            ? <button type="submit" className="btn btn-secundario" disabled={salvando} onClick={() => setDesmarcar(true)}>Desmarcar exame</button>
            : <span />}
          <span className="linha">
            <button type="button" className="btn btn-secundario" onClick={onFechar}>Cancelar</button>
            <button type="submit" className="btn btn-primario" disabled={salvando} onClick={() => setDesmarcar(false)}>
              {salvando ? <Spinner /> : aluno.dataExame ? 'Remarcar' : 'Agendar exame'}
            </button>
          </span>
        </div>
      </form>
    </Modal>
  )
}

function tempo(s: StatusGraduacao) {
  if (s.situacao === 'EM_CONFERENCIA') return <span className="muted">—</span>
  if (s.situacao === 'EXAME_AGENDADO') return <>Exame em <strong>{data(s.dataExame)}</strong></>
  if (s.porTreinos) {
    return <>{s.presencas} / {s.presencasMinimas} treinos{s.treinosRestantes ? <span className="muted"> · faltam {s.treinosRestantes}</span> : null}</>
  }
  if (s.situacao === 'AGUARDANDO_TEMPO' && s.mesesRestantes != null) {
    return <>{s.meses} / {s.mesesMinimos} meses <span className="muted">· faltam {s.mesesRestantes}</span></>
  }
  return <>{s.meses} / {s.mesesMinimos} meses</>
}

export default function ProximasGraduacoes() {
  const [filtro, setFiltro] = useState<Filtro | null>(null)
  const [busca, setBusca] = useState('')
  const [acao, setAcao] = useState<{ tipo: 'grau' | 'exame' | 'aprovacao'; aluno: StatusGraduacao } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const { dados, erro, carregando, recarregar } = useCarregar(
    () => api.get<StatusGraduacao[]>('/api/graduacao/status?somenteAptos=false'), [], 'graduacao:status')

  const todos = dados || []
  const contagem = Object.fromEntries(FILTROS.map((f) => [f, todos.filter((s) => s.situacao === f).length])) as Record<(typeof FILTROS)[number], number>
  const ativo: Filtro = filtro ?? (dados ? (FILTROS.find((f) => contagem[f] > 0) ?? 'TODOS') : FILTROS[0])
  const termo = busca.trim().toLowerCase()
  const lista = todos
    .filter((s) => ativo === 'TODOS' || s.situacao === ativo)
    .filter((s) => !termo || s.nome.toLowerCase().includes(termo))

  const fechar = () => setAcao(null)
  const feito = (texto: string) => {
    setAcao(null)
    setMsg(texto)
    void recarregar()
  }
  const graduado = (r: Graduacao) => feito(`${r.alunoNome} graduado(a) para ${nomeFaixa(r.faixaNova)}${r.grausNova ? ` · ${r.grausNova}º grau` : ''}.`
    + (r.planoNovo ? ` Plano alterado automaticamente para "${r.planoNovo}".` : '')
    + (r.avisoPlano ? ` ${r.avisoPlano}` : ''))

  function botao(s: StatusGraduacao) {
    const abrir = (tipo: 'grau' | 'exame' | 'aprovacao') => () => {
      setMsg(null)
      setAcao({ tipo, aluno: s })
    }
    switch (s.situacao) {
      case 'PODE_RECEBER_GRAU':
        return <button className="btn btn-pequeno btn-primario" onClick={abrir('grau')}>Dar grau</button>
      case 'APTO_EXAME_FAIXA':
        return <button className="btn btn-pequeno btn-primario" onClick={abrir('exame')}>Agendar exame</button>
      case 'EXAME_AGENDADO':
        return (
          <>
            <button className="btn btn-pequeno btn-secundario" onClick={abrir('exame')}>Remarcar</button>
            <button className="btn btn-pequeno btn-primario" onClick={abrir('aprovacao')}>Registrar aprovação</button>
          </>
        )
      case 'EM_CONFERENCIA':
        return <Link className="btn btn-pequeno btn-secundario" to="/graduacao/conferencia">Conferir</Link>
      default:
        return null
    }
  }

  return (
    <>
      <Cabecalho titulo="Próximas graduações" sub={<>A próxima etapa depende do <Link to="/graduacao/regras">tempo mínimo</Link> na graduação atual (grau e faixa têm tempos próprios). Nas faixas sem tempo mínimo, contam os treinos.</>} />
      {msg && <div className="alerta-box ok">{msg}</div>}
      <div className="filtros">
        <input className="input" placeholder="Buscar aluno" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select className="input" style={{ flex: '0 1 280px' }} value={ativo} onChange={(e) => setFiltro(e.target.value as Filtro)} aria-label="Situação">
          {FILTROS.map((f) => <option key={f} value={f}>{SITUACOES[f].rotulo}{dados ? ` (${contagem[f]})` : ''}</option>)}
          <option value="TODOS">Todos os alunos{dados ? ` (${todos.length})` : ''}</option>
        </select>
      </div>
      <Erro erro={erro} />
      <div className="card" style={{ padding: 0 }}>
        {carregando && !dados ? <div className="carregando">Carregando…</div> : lista.length === 0 ? (
          <div className="vazio">{termo ? 'Nenhum aluno encontrado.' : VAZIO[ativo]}</div>
        ) : (
          <table className="tabela">
            <thead><tr><th>Aluno</th><th>Faixa atual</th><th>Próxima etapa</th><th>Requisito</th><th>Frequência</th><th /></tr></thead>
            <tbody>
              {lista.map((s) => (
                <tr key={s.alunoId}>
                  <td className="sem-rotulo"><Pessoa nome={s.nome} foto={s.foto} sub={s.contandoDesde ? `desde ${data(s.contandoDesde)}` : 'sem data da última graduação'} /></td>
                  <td data-label="Faixa"><Faixa faixa={s.faixa} graus={s.graus} /></td>
                  <td data-label="Próxima etapa">
                    {nomeEtapa(s) ?? <span className="muted">Graduação máxima</span>}
                    {ativo === 'TODOS' && SITUACOES[s.situacao] && <> <span className={`selo ${SITUACOES[s.situacao].selo}`}>{SITUACOES[s.situacao].rotulo}</span></>}
                  </td>
                  <td data-label="Requisito">{tempo(s)}</td>
                  <td data-label="Treinos" className="muted">{textoTreinos(s.presencasDesdeUltimaGraduacao ?? s.presencas)}</td>
                  <td className="acoes-linha">{botao(s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {acao?.tipo === 'grau' && <ModalGraduar aluno={acao.aluno} onFechar={fechar} onFeito={graduado} />}
      {acao?.tipo === 'aprovacao' && <ModalGraduar aluno={acao.aluno} aprovacao onFechar={fechar} onFeito={graduado} />}
      {acao?.tipo === 'exame' && <ModalExame aluno={acao.aluno} onFechar={fechar} onFeito={(s) => feito(
        s.dataExame ? `Exame de faixa de ${s.nome} agendado para ${data(s.dataExame)}.` : `Exame de faixa de ${s.nome} desmarcado.`)} />}
    </>
  )
}
