import type { Faixa as TipoFaixa } from '@angrafight/shared'
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DependencyList, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { mensagemDeErro } from '../lib/api'
import { COR_FAIXA, iniciais, nomeFaixa } from '../lib/format'
import { secaoDaRota } from '../lib/menu'
import Icon from './Icon'

export function Faixa({ faixa, graus = 0, comNome = true }: { faixa: TipoFaixa | null | undefined; graus?: number; comNome?: boolean }) {
  if (!faixa) return null
  const listras = Array.from({ length: graus }, (_, i) => <i key={i} />)
  return (
    <span className="faixa-rotulo" title={`${nomeFaixa(faixa)} · ${graus} grau(s)`}>
      <span className={`faixa ${faixa === 'PRETA' ? 'preta' : ''}`}>
        <span className="corpo" style={{ background: COR_FAIXA[faixa] }} />
        <span className="ponteira">{listras}</span>
      </span>
      {comNome && (
        <span>
          {nomeFaixa(faixa)}
          {graus > 0 ? ` · ${graus}º` : ''}
        </span>
      )}
    </span>
  )
}

export function Avatar({ nome, foto, grande = false }: { nome: string; foto?: string | null; grande?: boolean }) {
  const cls = `avatar${grande ? ' grande' : ''}`
  return foto ? <img className={cls} src={foto} alt={nome} /> : <span className={cls}>{iniciais(nome)}</span>
}

export function Pessoa({ nome, foto, sub }: { nome: string; foto?: string | null; sub?: ReactNode }) {
  return (
    <div className="pessoa">
      <Avatar nome={nome} foto={foto} />
      <div className="info">
        <strong>{nome}</strong>
        {sub && <small>{sub}</small>}
      </div>
    </div>
  )
}

export function Rotulo({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`eyebrow ${className}`}>{children}</span>
}

export function Cabecalho({ titulo, sub, secao, children }: { titulo: ReactNode; sub?: ReactNode; secao?: string; children?: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <header className="pagina-cabecalho">
      <div className="titulos">
        <Rotulo>{secao || secaoDaRota(pathname)}</Rotulo>
        <h1>{titulo}</h1>
        {sub && <p className="cabecalho-sub">{sub}</p>}
      </div>
      {children && <div className="acoes">{children}</div>}
    </header>
  )
}

export function CardTopo({ rotulo, titulo, meta }: { rotulo?: ReactNode; titulo?: ReactNode; meta?: ReactNode }) {
  return (
    <div className="card-topo">
      <div>
        {rotulo && <Rotulo>{rotulo}</Rotulo>}
        {titulo && <h2 className="card-titulo">{titulo}</h2>}
      </div>
      {meta && <div className="card-meta">{meta}</div>}
    </div>
  )
}

const semMovimento = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function Contador({
  valor,
  formatar = (v) => Math.round(v).toLocaleString('pt-BR'),
  duracao = 800,
}: {
  valor: number | string | null | undefined
  formatar?: (v: number) => string
  duracao?: number
}) {
  const alvo = Number(valor) || 0
  const [atual, setAtual] = useState(() => (semMovimento() ? alvo : 0))
  const de = useRef(atual)
  useEffect(() => {
    if (semMovimento()) {
      de.current = alvo
      return undefined
    }
    const inicio = performance.now()
    const origem = de.current
    let id = 0
    const passo = (t: number) => {
      const p = Math.min(1, (t - inicio) / duracao)
      const v = origem + (alvo - origem) * (1 - (1 - p) ** 3)
      de.current = v
      setAtual(v)
      if (p < 1) id = requestAnimationFrame(passo)
    }
    id = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(id)
  }, [alvo, duracao])
  return <>{formatar(semMovimento() ? alvo : atual)}</>
}

export function Modal({ titulo, onFechar, children, rodape }: { titulo: string; onFechar: () => void; children: ReactNode; rodape?: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onFechar()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onFechar])
  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={titulo}>
        <header>
          <h2>{titulo}</h2>
          <button className="btn btn-icone" onClick={onFechar} aria-label="Fechar">
            <Icon nome="fechar" />
          </button>
        </header>
        <div className="corpo">{children}</div>
        {rodape && <footer>{rodape}</footer>}
      </div>
    </div>
  )
}

export function Erro({ erro }: { erro: ReactNode }) {
  return erro ? (
    <div className="alerta-box erro" role="alert">
      {erro}
    </div>
  ) : null
}

export function Spinner() {
  return <span className="spin" aria-label="Carregando" />
}

const cache = new Map<string, unknown>()
export const limparCache = (): void => cache.clear()

export interface Carregamento<T> {
  dados: T | null
  erro: string | null
  carregando: boolean
  recarregar: () => Promise<void>
}

/** Carrega dados ao montar e quando `deps` mudam; com `chave`, mostra o último valor enquanto recarrega. */
export function useCarregar<T>(fn: () => Promise<T>, deps: DependencyList = [], chave: string | null = null): Carregamento<T> {
  const [estado, setEstado] = useState<Omit<Carregamento<T>, 'recarregar'>>(() => ({
    dados: chave ? ((cache.get(chave) as T | undefined) ?? null) : null,
    erro: null,
    carregando: true,
  }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const carregar = useCallback(fn, deps)
  const recarregar = useCallback(async () => {
    setEstado((s) => ({ dados: chave ? ((cache.get(chave) as T | undefined) ?? null) : s.dados, erro: null, carregando: true }))
    try {
      const dados = await carregar()
      if (chave) cache.set(chave, dados)
      setEstado({ dados, erro: null, carregando: false })
    } catch (e) {
      setEstado((s) => ({ dados: s.dados, erro: mensagemDeErro(e), carregando: false }))
    }
  }, [carregar, chave])
  useEffect(() => {
    void recarregar()
  }, [recarregar])
  return { ...estado, recarregar }
}

/** Evento de mudança de qualquer campo de formulário. */
export type EventoCampo = ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
