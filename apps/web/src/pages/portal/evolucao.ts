import { api, comoErro } from '../../lib/api'
import { useAuth } from '../../lib/auth'

/** GET do portal: um 403 significa que o aluno ainda usa a senha padrão. */
export function useApiAluno() {
  const { atualizarUsuario } = useAuth()
  return async <T,>(url: string): Promise<T> => {
    try {
      return await api.get<T>(url)
    } catch (e) {
      if (comoErro(e).status === 403) atualizarUsuario({ senhaPadrao: true })
      throw e
    }
  }
}

export const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`
