import { useEffect, useState } from 'react'
import { mensagemDeErro } from '../lib/api'
import { ativarPush, desativarPush, ehIOS, estadoPush, type EstadoPush, type PerfilPush } from '../lib/push'
import Icon from './Icon'
import { Modal, Rotulo, Spinner } from './ui'

let atual: EstadoPush | null = null
const ouvintes = new Set<(e: EstadoPush) => void>()
const publicar = (e: EstadoPush) => {
  atual = e
  ouvintes.forEach((f) => f(e))
}

const CHAVE_CONVITE = 'angrafight.convitePush'

const TEXTO = {
  equipe: 'Receba um aviso no celular quando um pagamento for confirmado, com o nome do aluno.',
  aluno: 'Receba um aviso no celular quando houver uma nova mensalidade ou cobrança.',
}

export function useNotificacoes(perfil: PerfilPush) {
  const [estado, setEstado] = useState<EstadoPush | null>(atual)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    ouvintes.add(setEstado)
    if (atual === null) void estadoPush().then(publicar)
    return () => {
      ouvintes.delete(setEstado)
    }
  }, [])

  function ativar() {
    setErro(null)
    setOcupado(true)
    ativarPush(perfil)
      .then(() => publicar('ativo'))
      .catch(async (e: unknown) => {
        setErro(mensagemDeErro(e))
        publicar(await estadoPush())
      })
      .finally(() => setOcupado(false))
  }

  async function desativar() {
    setOcupado(true)
    try {
      await desativarPush(perfil)
    } finally {
      publicar(await estadoPush())
      setOcupado(false)
    }
  }

  return { estado, ocupado, erro, ativar, desativar }
}

function Instrucoes({ estado, onFechar }: { estado: EstadoPush; onFechar: () => void }) {
  return (
    <Modal titulo="Ativar notificações" onFechar={onFechar}>
      {estado === 'instalar' ? (
        <div className="instrucoes-push">
          <p>No iPhone e no iPad, as notificações só funcionam com o sistema <b>adicionado à Tela de Início</b>:</p>
          <ol>
            <li>No Safari, toque em <b>Compartilhar</b> (o quadrado com a seta para cima).</li>
            <li>Escolha <b>Adicionar à Tela de Início</b> e confirme.</li>
            <li>Abra o sistema <b>pelo ícone novo</b>, entre e toque em <b>Ativar notificações</b>.</li>
          </ol>
        </div>
      ) : (
        <div className="instrucoes-push">
          <p>As notificações deste site foram <b>bloqueadas</b> neste aparelho.</p>
          {ehIOS()
            ? <p>Abra <b>Ajustes → Notificações</b>, encontre o app do sistema na lista e ative <b>Permitir Notificações</b>.</p>
            : <p>Toque no <b>cadeado</b> ao lado do endereço do site, em <b>Permissões</b>, e libere <b>Notificações</b>. Depois recarregue a página.</p>}
        </div>
      )}
      <div className="linha" style={{ justifyContent: 'flex-end', marginTop: 18 }}>
        <button className="btn btn-primario" onClick={onFechar}>Entendi</button>
      </div>
    </Modal>
  )
}

export function ItemNotificacoes({ perfil }: { perfil: PerfilPush }) {
  const { estado, ocupado, ativar, desativar } = useNotificacoes(perfil)
  const [ajuda, setAjuda] = useState(false)
  if (!estado || estado === 'indisponivel') return null

  const selo = ({ ativo: 'Ativas', inativo: 'Ativar', instalar: 'Ativar', bloqueado: 'Bloqueadas' } as const)[estado]
  function clicar() {
    if (ocupado) return
    if (estado === 'inativo') ativar()
    else if (estado === 'ativo') {
      if (window.confirm('Parar de receber notificações neste aparelho?')) void desativar()
    } else setAjuda(true)
  }

  return (
    <>
      <button type="button" className={`menu-link item-push ${estado}`} onClick={clicar} title="Notificações" aria-busy={ocupado}>
        <Icon nome="sino" /> <span className="rotulo-nav">Notificações</span>
        <span className="rotulo-nav selo-push">{ocupado ? <Spinner /> : selo}</span>
      </button>
      {ajuda && <Instrucoes estado={estado} onFechar={() => setAjuda(false)} />}
    </>
  )
}

export function ConviteNotificacoes({ perfil }: { perfil: PerfilPush }) {
  const { estado, ocupado, erro, ativar } = useNotificacoes(perfil)
  const [fechado, setFechado] = useState(() => {
    try {
      return localStorage.getItem(CHAVE_CONVITE) === '1'
    } catch {
      return false
    }
  })
  const [ajuda, setAjuda] = useState(false)
  if (fechado || (estado !== 'inativo' && estado !== 'instalar')) return erro ? <div className="alerta-box erro">{erro}</div> : null

  const fechar = () => {
    setFechado(true)
    try {
      localStorage.setItem(CHAVE_CONVITE, '1')
    } catch {
      /* armazenamento indisponível */
    }
  }

  return (
    <div className="convite-push">
      <span className="convite-icone"><Icon nome="sino" /></span>
      <div className="convite-texto">
        <Rotulo>Notificações</Rotulo>
        <p>{TEXTO[perfil === 'ALUNO' ? 'aluno' : 'equipe']}</p>
        {erro && <small className="convite-erro">{erro}</small>}
      </div>
      <div className="convite-acoes">
        <button className="btn btn-primario" disabled={ocupado} onClick={() => (estado === 'instalar' ? setAjuda(true) : ativar())}>
          {ocupado ? <Spinner /> : 'Ativar notificações'}
        </button>
        <button className="btn btn-icone" onClick={fechar} title="Agora não" aria-label="Fechar convite"><Icon nome="fechar" /></button>
      </div>
      {ajuda && <Instrucoes estado={estado} onFechar={() => setAjuda(false)} />}
    </div>
  )
}
