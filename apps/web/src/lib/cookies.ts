const UM_ANO = 60 * 60 * 24 * 365
export const CONSENTIMENTO = 'af_cookies'
export const EMAIL = 'af_email'

export type Consentimento = 'todos' | 'essenciais'

export function lerCookie(nome: string): string | null {
  const par = document.cookie.split('; ').find((c) => c.startsWith(`${nome}=`))
  return par ? decodeURIComponent(par.slice(nome.length + 1)) : null
}

export function gravarCookie(nome: string, valor: string, maxAge = UM_ANO): void {
  const seguro = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${nome}=${encodeURIComponent(valor)}; Max-Age=${maxAge}; Path=/; SameSite=Lax${seguro}`
}

export function apagarCookie(nome: string): void {
  document.cookie = `${nome}=; Max-Age=0; Path=/; SameSite=Lax`
}

export const consentimento = (): string | null => lerCookie(CONSENTIMENTO)

export function definirConsentimento(valor: Consentimento | string): void {
  gravarCookie(CONSENTIMENTO, valor)
  if (valor !== 'todos') apagarCookie(EMAIL)
  window.dispatchEvent(new Event('af-cookies-alterado'))
}

export const podeUsarFuncionais = (): boolean => consentimento() === 'todos'

export function abrirPreferenciasCookies(): void {
  window.dispatchEvent(new Event('af-cookies-abrir'))
}
