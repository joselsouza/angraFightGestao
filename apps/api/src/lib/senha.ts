import bcrypt from 'bcryptjs'

/**
 * BCrypt compatível com o BCryptPasswordEncoder do Spring (custo 10). O prefixo fica "$2a$",
 * o mesmo que o Java grava, para o banco continuar legível pelos dois back-ends.
 */
export async function hashSenha(senha: string): Promise<string> {
  const h = await bcrypt.hash(senha, 10)
  return h.replace(/^\$2b\$/, '$2a$')
}

export async function conferirSenha(senha: string, hash: string | null | undefined): Promise<boolean> {
  if (!hash) return false
  try {
    return await bcrypt.compare(senha, hash)
  } catch {
    return false
  }
}
