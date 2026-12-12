import type { CicloCobranca, Cobranca, ConfigAsaas, FormaCobranca, Mensalidade, StatusCobranca, TipoCobranca } from '@angrafight/shared'
import { useState } from 'react'
import { api, mensagemDeErro } from '../../lib/api'
import { brl, competenciaLabel, data, whatsappLink } from '../../lib/format'
import { Spinner } from '../../components/ui'
import Icon from '../../components/Icon'
import academia from 'virtual:academia'

export const FORMAS: Record<FormaCobranca, string> = {
  INDEFINIDA: 'Aluno escolhe (PIX, cartão ou boleto)',
  PIX: 'PIX',
  CARTAO: 'Cartão de crédito',
  BOLETO: 'Boleto',
}

export const CICLOS: Record<CicloCobranca, string> = { MENSAL: 'Mensal', TRIMESTRAL: 'Trimestral', SEMESTRAL: 'Semestral', ANUAL: 'Anual' }

export const DIAS_ALERTA = 5

export function tipoLabel(c: { tipo: TipoCobranca; ciclo: CicloCobranca | null }): string {
  return c.tipo === 'RECORRENTE' ? `Recorrente · ${(c.ciclo && CICLOS[c.ciclo]) || ''}` : 'Única'
}

export function SeloCobranca({ c }: { c: { status: StatusCobranca } }) {
  switch (c.status) {
    case 'PAGA': return <span className="selo ok">Paga</span>
    case 'VENCIDA': return <span className="selo erro">Vencida</span>
    case 'ESTORNADA': return <span className="selo neutro">Estornada</span>
    case 'ENCERRADA': return <span className="selo neutro">Encerrada</span>
    default: return <span className="selo alerta">Em aberto</span>
  }
}

export function Prazo({ c }: { c: Pick<Cobranca, 'diasParaVencer' | 'status'> }) {
  if (c.diasParaVencer == null || (c.status !== 'PENDENTE' && c.status !== 'VENCIDA')) return null
  const d = c.diasParaVencer
  if (d < 0) return <span className="selo erro">há {-d} dia{d === -1 ? '' : 's'}</span>
  if (d === 0) return <span className="selo erro">vence hoje</span>
  if (d <= DIAS_ALERTA) return <span className="selo alerta">em {d} dia{d === 1 ? '' : 's'}</span>
  return <span className="muted" style={{ fontSize: 12 }}>em {d} dias</span>
}

async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = texto
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

export function BotaoCopiar({ link, pequeno = true, rotulo = 'Copiar link' }: { link: string | null; pequeno?: boolean; rotulo?: string }) {
  const [copiado, setCopiado] = useState(false)
  if (!link) return null
  async function copiar(texto: string) {
    if (await copiarTexto(texto)) {
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    } else {
      window.prompt('Copie o link da cobrança:', texto)
    }
  }
  return (
    <button type="button" className={`btn btn-secundario ${pequeno ? 'btn-pequeno' : ''}`} onClick={() => void copiar(link)}>
      <Icon nome="link" /> {copiado ? 'Copiado!' : rotulo}
    </button>
  )
}

/** Quem recebe a mensagem: o responsável, se houver, ou o próprio aluno. */
export type Contatavel = Pick<Mensalidade, 'alunoNome' | 'alunoTelefone' | 'responsavelNome' | 'responsavelTelefone'>

/** Dados usados na mensagem de WhatsApp de uma cobrança ou mensalidade. */
export type CobrancaComLink = Contatavel & { link: string | null; valor: number; vencimento: string | null; descricao?: string | null }

export function contato(c: Contatavel) {
  const primeiro = (n: string) => n.trim().split(/\s+/)[0]
  if (c.responsavelNome) {
    return { nome: primeiro(c.responsavelNome), telefone: c.responsavelTelefone, referente: `, referente a ${primeiro(c.alunoNome)}` }
  }
  return { nome: primeiro(c.alunoNome), telefone: c.alunoTelefone, referente: '' }
}

export function mensagemWhatsapp(c: CobrancaComLink): string {
  const { nome } = contato(c)
  return `Olá, ${nome}! Segue o link para pagamento de ${c.descricao || `sua cobrança ${academia.nome}`} `
    + `(${brl(c.valor)}, vencimento ${data(c.vencimento)}):\n${c.link}${fecho()}`
}

export function BotaoWhatsapp({ c, texto, pequeno = true }: { c: CobrancaComLink; texto?: string; pequeno?: boolean }) {
  const wa = whatsappLink(contato(c).telefone)
  if (!wa || !c.link) return null
  return (
    <a className={`btn btn-secundario ${pequeno ? 'btn-pequeno' : ''}`} href={`${wa}?text=${encodeURIComponent(texto || mensagemWhatsapp(c))}`}
      target="_blank" rel="noreferrer">
      Enviar no WhatsApp
    </a>
  )
}

export function AvisoConfig({ config }: { config: ConfigAsaas | null | undefined }) {
  if (!config) return null
  if (!config.configurado) {
    return (
      <div className="alerta-box aviso">
        Integração com o Asaas ainda não configurada. Defina <code>ASAAS_API_KEY</code> no servidor para gerar links de pagamento.
      </div>
    )
  }
  return (
    <>
      {config.sandbox && (
        <div className="alerta-box info">
          Ambiente de <strong>testes (sandbox)</strong> do Asaas: as cobranças não são reais.
        </div>
      )}
      {!config.webhook && (
        <div className="alerta-box info">
          Webhook do Asaas não configurado: os pagamentos feitos pelo link são conferidos uma vez por dia
          ou ao clicar em "Atualizar com Asaas".
        </div>
      )}
    </>
  )
}

const fecho = () => (academia.despedida ? `\n\n${academia.despedida}` : '')

export function mensagemMensalidade(m: Mensalidade, atrasada = false): string {
  const { nome, referente } = contato(m)
  const mes = competenciaLabel(m.competencia.slice(0, 7))
  return atrasada
    ? `Olá, ${nome}! Passando para lembrar da mensalidade ${academia.nome} de ${mes}${referente} (${brl(m.valor)}), vencida em ${data(m.vencimento)}. Para pagar por PIX ou cartão:\n${m.link}${fecho()}`
    : `Olá, ${nome}! Segue o link da mensalidade ${academia.nome} de ${mes}${referente} (${brl(m.valor)}, vencimento ${data(m.vencimento)}). Dá para pagar por PIX ou cartão:\n${m.link}${fecho()}`
}

export async function gerarLinkMensalidade(m: Mensalidade): Promise<Mensalidade | null> {
  let cpf: string | null = null
  if (!m.alunoComCpf) {
    cpf = window.prompt(`CPF de ${m.alunoNome} (o Asaas exige para gerar o link):`)
    if (!cpf) return null
  }
  return api.post<Mensalidade>(`/api/financeiro/mensalidades/${m.id}/link`, { cpf })
}

export function AcoesLink({
  m,
  atrasada = false,
  onGerado,
  onErro,
}: {
  m: Mensalidade
  atrasada?: boolean
  onGerado?: (m: Mensalidade) => void
  onErro?: (msg: string) => void
}) {
  const [gerando, setGerando] = useState(false)
  if (m.status !== 'PENDENTE') return null
  if (m.link) {
    return <><BotaoCopiar link={m.link} /><BotaoWhatsapp c={m} texto={mensagemMensalidade(m, atrasada)} /></>
  }
  async function gerar() {
    setGerando(true)
    try {
      const r = await gerarLinkMensalidade(m)
      if (r) onGerado?.(r)
    } catch (e) {
      onErro?.(mensagemDeErro(e))
    } finally {
      setGerando(false)
    }
  }
  return (
    <button type="button" className="btn btn-secundario btn-pequeno" onClick={gerar} disabled={gerando}
      title="Gera o link de pagamento (PIX, cartão ou boleto) no Asaas">
      {gerando ? <Spinner /> : <><Icon nome="link" /> Gerar link</>}
    </button>
  )
}
