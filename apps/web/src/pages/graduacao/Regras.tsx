import type { RegraGraduacao } from '@angrafight/shared'
import type { FormEvent } from 'react'
import { useEffect, useState } from 'react'
import { api, mensagemDeErro } from '../../lib/api'
import { Cabecalho, Erro, Faixa, Spinner, useCarregar } from '../../components/ui'

const CAMPOS = ['presencasMinimas', 'mesesMinimosGrau', 'mesesMinimos'] as const
type Campo = (typeof CAMPOS)[number]

/** Linha editável: os números viram texto enquanto o usuário digita. */
type FormRegra = Pick<RegraGraduacao, 'faixa'> & Record<Campo, number | string>

const soTreinos = (r: FormRegra) => Number(r.mesesMinimos) === 0 && Number(r.mesesMinimosGrau) === 0

export default function Regras() {
  const { dados, erro, carregando } = useCarregar(() => api.get<RegraGraduacao[]>('/api/graduacao/regras'))
  const [form, setForm] = useState<FormRegra[]>([])
  const [salvando, setSalvando] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [erroSalvar, setErroSalvar] = useState<string | null>(null)

  useEffect(() => {
    if (dados) setForm(dados.map((r) => ({ ...r })))
  }, [dados])

  const alterar = (i: number, campo: Campo, valor: string) => setForm((f) => f.map((r, j) => (j === i ? { ...r, [campo]: valor } : r)))

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setSalvando(true); setMsg(null); setErroSalvar(null)
    try {
      const alteradas = form.filter((r, i) => CAMPOS.some((c) => Number(r[c]) !== dados?.[i]?.[c]))
      await Promise.all(alteradas.map((r) => api.put<RegraGraduacao>(`/api/graduacao/regras/${r.faixa}`, {
        presencasMinimas: Number(r.presencasMinimas), mesesMinimos: Number(r.mesesMinimos), mesesMinimosGrau: Number(r.mesesMinimosGrau),
      })))
      setMsg(alteradas.length ? `${alteradas.length} regra(s) atualizada(s).` : 'Nada para salvar.')
    } catch (e) { setErroSalvar(mensagemDeErro(e)) } finally { setSalvando(false) }
  }

  return (
    <>
      <Cabecalho titulo="Frequência mínima" sub={<>Para cada faixa atual, quantos meses desde a última graduação o aluno precisa para receber o <b>próximo grau</b> (meses mínimos dos graus) e para o <b>exame de troca de faixa</b> (meses mínimos da troca de faixa). Com os dois em 0, quem decide são os <b>treinos mínimos</b>.</>} />
      <Erro erro={erro || erroSalvar} />
      {msg && <div className="alerta-box ok">{msg}</div>}
      {carregando && !dados ? <div className="carregando">Carregando…</div> : (
        <form onSubmit={salvar}>
          <div className="card" style={{ padding: 0 }}>
            <table className="tabela">
              <thead><tr><th>Faixa atual</th><th>Treinos mínimos</th><th>Meses mínimos (graus)</th><th>Meses mínimos (troca de faixa)</th></tr></thead>
              <tbody>
                {form.map((r, i) => (
                  <tr key={r.faixa}>
                    <td className="sem-rotulo"><Faixa faixa={r.faixa} /></td>
                    <td data-label="Treinos mínimos">
                      <input className="input" type="number" min={0} max={1000} required style={{ width: 110 }}
                        value={r.presencasMinimas} onChange={(e) => alterar(i, 'presencasMinimas', e.target.value)} />
                      {soTreinos(r) && <span className="selo ok" style={{ marginLeft: 8 }}>só treinos</span>}
                    </td>
                    <td data-label="Meses mínimos (graus)">
                      <input className="input" type="number" min={0} max={240} required style={{ width: 110 }}
                        value={r.mesesMinimosGrau} onChange={(e) => alterar(i, 'mesesMinimosGrau', e.target.value)} />
                    </td>
                    <td data-label="Meses mínimos (troca de faixa)">
                      <input className="input" type="number" min={0} max={240} required style={{ width: 110 }}
                        value={r.mesesMinimos} onChange={(e) => alterar(i, 'mesesMinimos', e.target.value)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="linha" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
            <button className="btn btn-primario" disabled={salvando}>{salvando ? <Spinner /> : 'Salvar regras'}</button>
          </div>
        </form>
      )}
    </>
  )
}
