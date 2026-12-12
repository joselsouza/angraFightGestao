import * as faceapi from '@vladmandic/face-api'
import { analisar, carregarRedes, motorTf, type ImagemEntrada } from './face-core'

/** Escopo do worker (o tsconfig inclui a lib DOM, então tipamos o essencial). */
const escopo = self as unknown as {
  postMessage: (msg: unknown) => void
  onmessage: ((e: MessageEvent<Mensagem>) => void) | null
  OffscreenCanvasRenderingContext2D: unknown
}

type Mensagem = { id: number; tipo: 'carregar' } | { id: number; tipo: 'analisar'; imagem: ImageBitmap; unico: boolean }

const naoDisponivel = (): never => {
  throw new Error('não disponível no worker')
}
faceapi.env.setEnv({
  // o face-api aceita os equivalentes do OffscreenCanvas no worker
  Canvas: OffscreenCanvas as unknown as typeof HTMLCanvasElement,
  CanvasRenderingContext2D: escopo.OffscreenCanvasRenderingContext2D as typeof CanvasRenderingContext2D,
  Image: class {} as unknown as typeof HTMLImageElement,
  ImageData,
  Video: class {} as unknown as typeof HTMLVideoElement,
  createCanvasElement: () => new OffscreenCanvas(1, 1) as unknown as HTMLCanvasElement,
  createImageElement: naoDisponivel,
  createVideoElement: naoDisponivel,
  fetch: (url: string, init?: RequestInit) => fetch(url, init),
  readFile: naoDisponivel,
})

let pronto: Promise<string> | null = null

function carregar(): Promise<string> {
  if (!pronto) {
    pronto = (async () => {
      await motorTf(faceapi).setBackend('webgl')
      await motorTf(faceapi).ready()
      if (motorTf(faceapi).getBackend() !== 'webgl') throw new Error('WebGL indisponível no worker')
      await carregarRedes(faceapi)
      return motorTf(faceapi).getBackend()
    })()
    pronto.catch(() => {
      pronto = null
    })
  }
  return pronto
}

escopo.onmessage = async ({ data }) => {
  const { id, tipo } = data
  try {
    if (tipo === 'carregar') {
      escopo.postMessage({ id, ok: true, resultado: await carregar() })
    } else if (tipo === 'analisar') {
      await carregar()
      try {
        escopo.postMessage({ id, ok: true, resultado: await analisar(faceapi, data.imagem as ImagemEntrada, data.unico) })
      } finally {
        data.imagem.close?.()
      }
    }
  } catch (e) {
    escopo.postMessage({ id, ok: false, erro: e instanceof Error ? e.message : String(e) })
  }
}

escopo.postMessage({ tipo: 'vivo' })
