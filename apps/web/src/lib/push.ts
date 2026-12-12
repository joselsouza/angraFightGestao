import { api, BASE, tokenStore } from './api'

export type PerfilPush = 'ADMIN' | 'INSTRUTOR' | 'ALUNO' | string | undefined
export type EstadoPush = 'instalar' | 'indisponivel' | 'bloqueado' | 'ativo' | 'inativo'

const rotas = (perfil: PerfilPush) => (perfil === 'ALUNO' ? '/api/aluno/push' : '/api/push')

/** Safari no iOS expõe `navigator.standalone` quando o app foi instalado na tela inicial. */
type NavegadorIOS = Navigator & { standalone?: boolean }

export const ehIOS = (): boolean =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const instalado = (): boolean =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as NavegadorIOS).standalone === true

const suportado = (): boolean => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function inscricaoAtual(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/')
  return reg ? reg.pushManager.getSubscription() : null
}

export async function estadoPush(): Promise<EstadoPush> {
  if (!suportado()) return ehIOS() && !instalado() ? 'instalar' : 'indisponivel'
  if (Notification.permission === 'denied') return 'bloqueado'
  try {
    return (await inscricaoAtual()) && Notification.permission === 'granted' ? 'ativo' : 'inativo'
  } catch {
    return 'inativo'
  }
}

function chaveBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4)
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

const corpo = (sub: PushSubscription) => {
  const j = sub.toJSON()
  return { endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth }
}

export async function ativarPush(perfil: PerfilPush): Promise<void> {
  const permissao = await Notification.requestPermission()
  if (permissao !== 'granted') {
    throw new Error(
      permissao === 'denied'
        ? 'As notificações foram bloqueadas. Libere nas configurações do navegador ou do celular.'
        : 'Permissão não concedida.',
    )
  }
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    const { chavePublica } = await api.get<{ chavePublica: string }>('/api/push/chave')
    sub = await Promise.race([
      reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBytes(chavePublica) }),
      new Promise<never>((_, falhar) =>
        setTimeout(
          () => falhar(new Error('Este navegador não conseguiu ativar as notificações. Tente pelo Chrome, Safari ou Edge.')),
          20000,
        ),
      ),
    ])
  }
  await api.post(`${rotas(perfil)}/inscricao`, corpo(sub))
  await api.post(`${rotas(perfil)}/teste`).catch(() => {})
}

export async function desativarPush(perfil: PerfilPush): Promise<void> {
  const sub = await inscricaoAtual()
  if (!sub) return
  await api.post(`${rotas(perfil)}/inscricao/remover`, { endpoint: sub.endpoint }).catch(() => {})
  await sub.unsubscribe()
}

export async function sincronizarPush(perfil: PerfilPush): Promise<void> {
  if (!suportado() || Notification.permission !== 'granted') return
  const sub = await inscricaoAtual().catch(() => null)
  if (sub) await api.post(`${rotas(perfil)}/inscricao`, corpo(sub)).catch(() => {})
}

export function esquecerPushAoSair(perfil: PerfilPush): void {
  const token = tokenStore.get()
  if (!suportado() || !token) return
  inscricaoAtual()
    .then(async (sub) => {
      if (!sub) return
      await fetch(`${BASE}${rotas(perfil)}/inscricao/remover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ endpoint: sub.endpoint }),
        keepalive: true,
      }).catch(() => {})
      await sub.unsubscribe().catch(() => {})
    })
    .catch(() => {})
}
