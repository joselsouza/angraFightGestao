import type { Problema } from '@angrafight/shared'
import academia from 'virtual:academia'

export const BASE = (import.meta.env.VITE_API_URL || (import.meta.env.PROD && academia.apiUrl) || 'http://localhost:8080').replace(/\/$/, '')
const TOKEN_KEY = 'angrafight.token'

export const tokenStore = {
  get: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY)
    } catch {
      return null
    }
  },
  set: (t: string): void => {
    try {
      localStorage.setItem(TOKEN_KEY, t)
    } catch {
    }
  },
  clear: (): void => {
    try {
      localStorage.removeItem(TOKEN_KEY)
    } catch {
    }
  },
}

let onUnauthorized: () => void = () => {}
export function setUnauthorizedHandler(fn: () => void): void {
  onUnauthorized = fn
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

type Metodo = 'GET' | 'POST' | 'PUT' | 'DELETE'

async function request<T>(method: Metodo, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const token = tokenStore.get()
  if (token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiError(0, 'Não foi possível conectar ao servidor.')
  }
  if (res.status === 401 && !path.endsWith('/auth/login')) {
    onUnauthorized()
    throw new ApiError(401, 'Sessão expirada. Entre novamente.')
  }
  if (res.status === 204) return null as T
  const data = (await res.json().catch(() => null)) as (Partial<Problema> & { message?: string }) | null
  if (!res.ok) {
    throw new ApiError(res.status, data?.detail || data?.message || `Erro ${res.status}`)
  }
  return data as T
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T = null>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
  put: <T = null>(p: string, b?: unknown) => request<T>('PUT', p, b),
  del: <T = null>(p: string) => request<T>('DELETE', p),
}

export type ParametrosQuery = Record<string, string | number | boolean | null | undefined>

export function qs(params: ParametrosQuery): string {
  const s = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') s.set(k, String(v))
  })
  const str = s.toString()
  return str ? `?${str}` : ''
}

export function mensagemDeErro(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

export function comoErro(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError(0, mensagemDeErro(e))
}
