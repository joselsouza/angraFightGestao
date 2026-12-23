import type { MinhaCobranca, MinhaEvolucao, MinhaMensalidade, MinhaPresenca } from '@angrafight/shared'
import { Link } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { brl, data, hojeISO } from '../../lib/format'
import { Cabecalho, Erro, useCarregar } from '../../components/ui'
import Icon, { type NomeIcone } from '../../components/Icon'
import { ConviteNotificacoes } from '../../components/Notificacoes'
import { plural, useApiAluno } from './evolucao'

const valor = <T,>(r: PromiseSettledResult<T>): T | null => (r.status === 'fulfilled' ? r.value : null)

function Acao({
  to,
  rotulo,
  icone,
  titulo,
  detalhe,
  tom = '',
}: {
  to: string
  rotulo: string
  icone: NomeIcone
  titulo: string
  detalhe?: string
  tom?: string
}) {
  return (
    <Link to={to} className={`kpi ${tom}`}>
      <span className="rotulo">{rotulo}</span>
      <span className="kpi-icone"><Icon nome={icone} /></span>
      <span className="valor">{titulo}</span>
      {detalhe && <span className="detalhe">{detalhe}</span>}
    </Link>
  )
}

export default function InicioAluno() {
  const { usuario } = useAuth()
  const get = useApiAluno()
  const { dados, erro } = useCarregar(async () => {
    const r = await Promise.allSettled([
      get<MinhaPresenca[]>('/api/aluno/me/presencas'),
      get<MinhaEvolucao>('/api/aluno/me/evolucao'),
      get<MinhaMensalidade[]>('/api/aluno/me/mensalidades'),
      get<MinhaCobranca[]>('/api/aluno/me/cobrancas'),
    ] as const)
    if (r.every((x) => x.status === 'rejected')) throw (r[0] as PromiseRejectedResult).reason
    return { presencas: valor(r[0]), evolucao: valor(r[1]), mensalidades: valor(r[2]), cobrancas: valor(r[3]) }
  }, [], 'aluno:inicio')

  const hoje = hojeISO()
  const presencas = dados?.presencas
  const ultima = presencas?.[0]?.data
  const registradaHoje = ultima === hoje

  const e = dados?.evolucao

  const financeiroOk = !!(dados && dados.mensalidades && dados.cobrancas)
  const abertos = dados?.mensalidades && dados.cobrancas ? [
    ...dados.mensalidades.filter((m) => m.status === 'PENDENTE').map((m) => ({ valor: m.valor, vencimento: m.vencimento, atrasado: m.atrasada })),
    ...dados.cobrancas.filter((c) => c.status === 'PENDENTE' || c.status === 'VENCIDA')
      .map((c) => ({ valor: c.valor, vencimento: c.vencimento, atrasado: c.status === 'VENCIDA' })),
  ] : []
  const totalAberto = abertos.reduce((t, x) => t + Number(x.valor), 0)
  const atrasado = abertos.some((x) => x.atrasado)
  const proximo = abertos
    .filter((x): x is typeof x & { vencimento: string } => !!x.vencimento)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento))[0]

  const primeiroNome = (usuario?.nome || '').trim().split(/\s+/)[0]

  return (
    <>
      <Cabecalho secao="Área do aluno" titulo={primeiroNome ? `Olá, ${primeiroNome}` : 'Início'}
        sub="O que você quer conferir hoje?" />
      <Erro erro={erro} />
      <ConviteNotificacoes perfil="ALUNO" />

      {!dados ? <div className="carregando">Carregando…</div> : (
        <div className="grade-kpi acoes-aluno">
          <Acao to="/evolucao/presencas" rotulo="Presença de hoje" icone="presenca"
            tom={presencas ? (registradaHoje ? 'verde' : '') : ''}
            titulo={!presencas ? '—' : registradaHoje ? 'Registrada' : 'Não registrada'}
            detalhe={!presencas ? 'Não foi possível carregar'
              : registradaHoje && presencas[0]?.turma ? `Turma: ${presencas[0].turma}`
              : ultima ? `Último treino: ${data(ultima)}` : 'Nenhum treino registrado ainda'} />

          <Acao to="/evolucao" rotulo="Aulas no mês" icone="graduacao"
            titulo={e ? plural(e.aulasNoMes, 'aula', 'aulas') : '—'}
            detalhe={!e ? 'Não foi possível carregar' : `${plural(e.aulasNaSemana, 'aula', 'aulas')} nesta semana`} />

          <Acao to="/financeiro" rotulo="Mensalidade" icone="financeiro"
            tom={!financeiroOk ? '' : atrasado ? 'vermelho' : abertos.length ? '' : 'verde'}
            titulo={!financeiroOk ? '—' : abertos.length ? brl(totalAberto) : 'Em dia'}
            detalhe={!financeiroOk ? 'Não foi possível carregar'
              : atrasado ? 'Há cobrança atrasada · pagar agora'
              : proximo ? `Próximo vencimento: ${data(proximo.vencimento)}` : 'Nada em aberto'} />
        </div>
      )}
    </>
  )
}
