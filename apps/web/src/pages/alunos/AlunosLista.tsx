import type { Aluno, StatusGraduacao } from '@angrafight/shared'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, mensagemDeErro, qs } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { telefoneMask, whatsappLink } from '../../lib/format'
import { Cabecalho, Erro, Faixa, Modal, Pessoa, Spinner, limparCache, useCarregar } from '../../components/ui'
import Icon from '../../components/Icon'
import BarraGraduacao from '../../components/BarraGraduacao'

export default function AlunosLista() {
  const navigate = useNavigate()
  const { usuario } = useAuth()
  const podeExcluir = usuario?.perfil === 'ADMIN'
  const [excluindo, setExcluindo] = useState<Aluno | null>(null)
  const [busca, setBusca] = useState('')
  const [situacao, setSituacao] = useState('true')
  const { dados, erro, carregando, recarregar } = useCarregar(
    async () => {
      const [alunos, graduacao] = await Promise.all([
        api.get<Aluno[]>(`/api/alunos${qs({ ativo: situacao })}`),
        api.get<StatusGraduacao[]>('/api/graduacao/status?somenteAptos=false').catch(() => []),
      ])
      return { alunos, graduacao: new Map(graduacao.map((g) => [g.alunoId, g])) }
    },
    [situacao],
    `alunos:${situacao}`,
  )
  const termo = busca.trim().toLowerCase()
  const lista = (dados?.alunos || []).filter((a) => !termo || a.nome.toLowerCase().includes(termo) || (a.telefone || '').includes(termo))

  return (
    <>
      <Cabecalho titulo="Alunos">
        <Link className="btn btn-primario" to="/alunos/novo"><Icon nome="mais" /> Novo aluno</Link>
      </Cabecalho>
      <div className="filtros">
        <input className="input" placeholder="Buscar por nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select className="input" style={{ flex: '0 1 180px' }} value={situacao} onChange={(e) => setSituacao(e.target.value)}>
          <option value="true">Ativos</option>
          <option value="false">Inativos</option>
          <option value="">Todos</option>
        </select>
      </div>
      <Erro erro={erro} />
      <div className="card" style={{ padding: 0 }}>
        {carregando && !dados ? <div className="carregando">Carregando…</div> : lista.length === 0 ? (
          <div className="vazio">Nenhum aluno encontrado.</div>
        ) : (
          <table className="tabela">
            <thead>
              <tr><th>Aluno</th><th>Faixa</th><th>Graduação</th><th>Plano</th><th>Telefone</th><th>Rosto</th><th /></tr>
            </thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/alunos/${a.id}`)}>
                  <td className="sem-rotulo"><Pessoa nome={a.nome} foto={a.foto} sub={a.ativo ? null : 'Inativo'} /></td>
                  <td data-label="Faixa"><Faixa faixa={a.faixa} graus={a.graus} /></td>
                  <td data-label="Graduação">{dados?.graduacao.get(a.id) ? <BarraGraduacao compacta status={dados?.graduacao.get(a.id)} /> : <span className="muted">—</span>}</td>
                  <td data-label="Plano">
                    {a.planoNome || <span className="muted">—</span>}
                  </td>
                  <td data-label="Telefone">
                    {a.telefone ? (
                      <a href={whatsappLink(a.telefone) ?? undefined} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
                        className="linha" style={{ textDecoration: 'none' }}>
                        {telefoneMask(a.telefone)}
                      </a>
                    ) : '—'}
                  </td>
                  <td data-label="Rosto">
                    {a.reconhecimentoFacialAtivo ? <span className="selo ok">Cadastrado</span> : <span className="selo neutro">Não</span>}
                  </td>
                  <td className="acoes-linha">
                    {podeExcluir && (
                      <button type="button" className="btn btn-texto btn-pequeno texto-perigo"
                        onClick={(e) => { e.stopPropagation(); setExcluindo(a) }}>
                        Excluir
                      </button>
                    )}
                    <span className="btn btn-texto btn-pequeno">Editar <Icon nome="seta-dir" /></span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="muted" style={{ fontFamily: 'var(--fonte-mono)', fontSize: 12, letterSpacing: '.08em', textTransform: 'uppercase' }}>{lista.length} aluno(s)</p>
      {excluindo && (
        <ModalExcluir aluno={excluindo} onFechar={() => setExcluindo(null)}
          onExcluido={() => { setExcluindo(null); limparCache(); void recarregar() }} />
      )}
    </>
  )
}

function ModalExcluir({ aluno, onFechar, onExcluido }: { aluno: Aluno; onFechar: () => void; onExcluido: () => void }) {
  const [confirmacao, setConfirmacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const confirmado = confirmacao.trim().toUpperCase() === 'EXCLUIR'

  async function excluir(e: FormEvent) {
    e.preventDefault()
    if (!confirmado) return
    setEnviando(true); setErro(null)
    try { await api.del(`/api/alunos/${aluno.id}/definitivo`); onExcluido() } catch (e) { setErro(mensagemDeErro(e)); setEnviando(false) }
  }

  return (
    <Modal titulo="Excluir aluno definitivamente" onFechar={onFechar}>
      <form onSubmit={excluir} style={{ display: 'grid', gap: 14 }}>
        <Erro erro={erro} />
        <Pessoa nome={aluno.nome} foto={aluno.foto} sub={aluno.ativo ? 'Ativo' : 'Inativo'} />
        <div className="alerta-box erro">
          Esta ação não pode ser desfeita. Serão apagados o cadastro, a foto e o rosto, as presenças, o histórico de graduações,
          as mensalidades, o histórico de cobranças e o acesso ao portal do aluno. Se quiser apenas tirar o aluno da lista de ativos,
          use “Desativar” na ficha dele.
        </div>
        <div className="campo">
          <label htmlFor="confirma-exclusao">Digite EXCLUIR para confirmar</label>
          <input id="confirma-exclusao" className="input" autoComplete="off" autoFocus value={confirmacao}
            onChange={(e) => setConfirmacao(e.target.value)} />
        </div>
        <div className="linha" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secundario" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="btn btn-perigo" disabled={!confirmado || enviando}>
            {enviando ? <Spinner /> : 'Excluir definitivamente'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
