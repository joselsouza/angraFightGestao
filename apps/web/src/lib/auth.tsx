import type { LoginAlunoResponse, LoginResponse, Scope } from '@angrafight/shared'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { limparCache } from '../components/ui'
import { api, setUnauthorizedHandler, tokenStore } from './api'
import { esquecerPushAoSair } from './push'

/** Usuário logado: da equipe (email) ou aluno (senhaPadrao). */
export interface UsuarioLogado {
  nome: string
  perfil: Scope
  email?: string
  senhaPadrao?: boolean
}

export interface Autenticacao {
  usuario: UsuarioLogado | null
  login: (email: string, senha: string) => Promise<void>
  loginAluno: (cpf: string, senha: string) => Promise<void>
  logout: () => void
  atualizarUsuario: (campos: Partial<UsuarioLogado>) => void
}

const AuthContext = createContext<Autenticacao | null>(null)
const USER_KEY = 'angrafight.user'
const ULTIMO_PERFIL_KEY = 'angrafight.ultimoPerfil'

export function ultimoPerfil(): string | null {
  try {
    return localStorage.getItem(ULTIMO_PERFIL_KEY)
  } catch {
    return null
  }
}

function lerUsuario(): UsuarioLogado | null {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as UsuarioLogado | null
  } catch {
    return null
  }
}

function gravar(chave: string, valor: string): void {
  try {
    localStorage.setItem(chave, valor)
  } catch {
    /* armazenamento indisponível */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<UsuarioLogado | null>(() => (tokenStore.get() ? lerUsuario() : null))

  const logout = useCallback(() => {
    tokenStore.clear()
    limparCache()
    try {
      localStorage.removeItem(USER_KEY)
    } catch {
      /* armazenamento indisponível */
    }
    setUsuario(null)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(logout)
  }, [logout])

  const sair = useCallback(() => {
    esquecerPushAoSair(lerUsuario()?.perfil)
    logout()
  }, [logout])

  const guardar = useCallback((u: UsuarioLogado) => {
    gravar(USER_KEY, JSON.stringify(u))
    gravar(ULTIMO_PERFIL_KEY, u.perfil)
    setUsuario(u)
  }, [])

  const login = useCallback(
    async (email: string, senha: string) => {
      const r = await api.post<LoginResponse>('/api/auth/login', { email, senha })
      tokenStore.set(r.token)
      guardar({ nome: r.nome, email: r.email, perfil: r.perfil })
    },
    [guardar],
  )

  const loginAluno = useCallback(
    async (cpf: string, senha: string) => {
      const r = await api.post<LoginAlunoResponse>('/api/aluno/auth/login', { cpf, senha })
      tokenStore.set(r.token)
      limparCache()
      guardar({ nome: r.nome, perfil: 'ALUNO', senhaPadrao: r.senhaPadrao })
    },
    [guardar],
  )

  const atualizarUsuario = useCallback((campos: Partial<UsuarioLogado>) => {
    setUsuario((u) => {
      if (!u) return u
      const n = { ...u, ...campos }
      gravar(USER_KEY, JSON.stringify(n))
      return n
    })
  }, [])

  const value = useMemo(
    () => ({ usuario, login, loginAluno, logout: sair, atualizarUsuario }),
    [usuario, login, loginAluno, sair, atualizarUsuario],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/** Contexto de autenticação (só use dentro de <AuthProvider>). */
export function useAuth(): Autenticacao {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth fora do AuthProvider')
  return ctx
}
