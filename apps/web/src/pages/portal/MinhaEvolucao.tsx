import type { MinhaEvolucao as TipoEvolucao, MinhaGraduacao, MinhaPresenca, OrigemPresenca } from '@angrafight/shared'
import { Link } from 'react-router-dom'
import { competenciaLabel, data, hojeISO } from '../../lib/format'
import { Cabecalho, CardTopo, Erro, Faixa, useCarregar } from '../../components/ui'
import { plural, useApiAluno } from './evolucao'

const SECAO = 'Área do aluno'

const periodoCurto = (inicio: string, fim: string): string => `${data(inicio).slice(0, 5)} a ${data(fim).slice(0, 5)}`

export default function MinhaEvolucao() {
  const get = useApiAluno()
  const { dados: e, erro, carregando } = useCarregar(() => get<TipoEvolucao>('/api/aluno/me/evolucao'), [], 'aluno:evolucao')

  return (
    <>
      <Cabecalho secao={SECAO} titulo="Minha evolução" sub="Quantas aulas você fez nesta semana e neste mês." />
      <Erro erro={erro} />
      {carregando && !e && <div className="carregando">Carregando…</div>}

      {e && (
        <div className="card evolucao">
          <CardTopo rotulo="Frequência" titulo="Suas aulas" />

          <dl className="evolucao-itens">
            <div>
              <dt>Aulas na semana</dt>
              <dd>
                {plural(e.aulasNaSemana, 'aula', 'aulas')}
                <small>Segunda a domingo · {periodoCurto(e.semanaInicio, e.semanaFim)}</small>
              </dd>
            </div>
            <div>
              <dt>Aulas no mês</dt>
              <dd>
                {plural(e.aulasNoMes, 'aula', 'aulas')}
                <small>{inicialMaiuscula(competenciaLabel(e.mesInicio.slice(0, 7)))}</small>
              </dd>
            </div>
          </dl>

          <p className="evolucao-nota">
            Cada dia de treino conta como uma aula, mesmo se você fez duas turmas no mesmo dia.
          </p>

          <div className="evolucao-links">
            <Link className="btn btn-secundario" to="/evolucao/presencas">Ver minhas presenças</Link>
          </div>
        </div>
      )}
    </>
  )
}

const inicialMaiuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1)

const ORIGEM: Record<OrigemPresenca, string> = { MANUAL: 'Chamada', RECONHECIMENTO_FACIAL: 'Reconhecimento facial' }

function diaRelativo(iso: string): string {
  const hoje = hojeISO()
  if (iso === hoje) return 'Hoje'
  const ontem = new Date(`${hoje}T12:00:00`)
  ontem.setDate(ontem.getDate() - 1)
  if (iso === ontem.toISOString().slice(0, 10)) return 'Ontem'
  return inicialMaiuscula(new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long' }))
}

export function MinhasPresencas() {
  const get = useApiAluno()
  const { dados, erro, carregando } = useCarregar(() => get<MinhaPresenca[]>('/api/aluno/me/presencas'), [], 'aluno:presencas')
  const lista = dados || []
  const hoje = hojeISO()
  const registradaHoje = lista.some((p) => p.data === hoje)

  const meses: { ym: string; itens: MinhaPresenca[]; dias: Set<string> }[] = []
  for (const p of lista) {
    const ym = p.data.slice(0, 7)
    let mes = meses.at(-1)
    if (mes?.ym !== ym) {
      mes = { ym, itens: [], dias: new Set() }
      meses.push(mes)
    }
    mes.itens.push(p)
    mes.dias.add(p.data)
  }

  return (
    <>
      <Cabecalho secao={SECAO} titulo="Minhas presenças" sub="Os treinos que a academia registrou para você.">
        <Link className="btn btn-texto" to="/evolucao">← Minha evolução</Link>
      </Cabecalho>
      <Erro erro={erro} />
      {dados && (
        <div className={`alerta-box ${registradaHoje ? 'ok' : 'info'}`}>
          {registradaHoje
            ? 'Presença de hoje registrada.'
            : 'Nenhuma presença registrada hoje. Treinou e não aparece? Fale com a recepção.'}
        </div>
      )}

      <div className="card" style={{ padding: 0 }}>
        {carregando && !dados ? <div className="carregando">Carregando…</div> : lista.length === 0 ? (
          <div className="vazio">Nenhum treino registrado ainda.</div>
        ) : (
          <table className="tabela">
            <thead><tr><th>Data</th><th>Dia</th><th>Turma</th><th>Registro</th></tr></thead>
            {meses.map((m) => (
              <tbody key={m.ym}>
                <tr className="linha-grupo">
                  <th colSpan={4} className="sem-rotulo">
                    <span>{inicialMaiuscula(competenciaLabel(m.ym))}</span>
                    <small className="muted"> · {plural(m.dias.size, 'treino', 'treinos')}</small>
                  </th>
                </tr>
                {m.itens.map((p, i) => (
                  <tr key={`${p.data}-${i}`}>
                    <td className="sem-rotulo"><strong>{data(p.data)}</strong></td>
                    <td data-label="Dia">{diaRelativo(p.data)}</td>
                    <td data-label="Turma">{p.turma ? `${p.turma}${p.horario ? ` · ${p.horario.slice(0, 5)}` : ''}` : '—'}</td>
                    <td data-label="Registro">{ORIGEM[p.origem] || '—'}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        )}
      </div>
    </>
  )
}

export function MinhasGraduacoes() {
  const get = useApiAluno()
  const { dados, erro, carregando } = useCarregar(() => get<MinhaGraduacao[]>('/api/aluno/me/graduacoes'), [], 'aluno:graduacoes')
  const lista = dados || []

  return (
    <>
      <Cabecalho secao={SECAO} titulo="Histórico de graduação" sub="Cada grau e faixa que você recebeu na academia.">
        <Link className="btn btn-texto" to="/evolucao">← Minha evolução</Link>
      </Cabecalho>
      <Erro erro={erro} />
      <div className="card" style={{ padding: 0 }}>
        {carregando && !dados ? <div className="carregando">Carregando…</div> : lista.length === 0 ? (
          <div className="vazio">Nenhuma graduação registrada no sistema ainda.</div>
        ) : (
          <table className="tabela">
            <thead><tr><th>Data</th><th>Graduação</th><th>Antes</th><th className="num">Treinos no período</th></tr></thead>
            <tbody>
              {lista.map((g, i) => (
                <tr key={`${g.data}-${i}`}>
                  <td className="sem-rotulo"><strong>{data(g.data)}</strong></td>
                  <td data-label="Graduação"><Faixa faixa={g.faixaNova} graus={g.grausNova} /></td>
                  <td data-label="Antes"><Faixa faixa={g.faixaAnterior} graus={g.grausAnterior} /></td>
                  <td data-label="Treinos no período" className="num">{g.presencasNoPeriodo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}
