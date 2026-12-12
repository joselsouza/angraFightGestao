export type TipoLogin = 'equipe' | 'aluno'

export function ehHostAluno(hostname: unknown): boolean {
  return typeof hostname === 'string' && hostname.toLowerCase().startsWith('alunos.')
}

export function loginInicial({
  pathname,
  hostname,
  ultimoPerfil,
}: {
  pathname: string
  hostname: string | undefined
  ultimoPerfil: string | null
}): TipoLogin {
  if (/^\/entrar\/?$/.test(pathname)) return 'equipe'
  if (pathname.startsWith('/aluno')) return 'aluno'
  if (ehHostAluno(hostname)) return 'aluno'
  return ultimoPerfil === 'ALUNO' ? 'aluno' : 'equipe'
}
