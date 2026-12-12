import type { RostoAnalisado } from './face-core'

export type { RostoAnalisado } from './face-core'

type TipoMotor = 'worker' | 'pagina'

interface Motor {
  tipo: TipoMotor
  analisar: (canvas: HTMLCanvasElement, unico: boolean) => Promise<RostoAnalisado[]>
}

interface MotorWorker extends Motor {
  carregar: () => Promise<unknown>
  encerrar: () => void
}

/** Mensagens que o worker devolve (ver face.worker.ts). */
type RespostaWorker = { tipo: 'vivo' } | { tipo?: undefined; id: number; ok: true; resultado: unknown } | { tipo?: undefined; id: number; ok: false; erro: string }

interface Pendente {
  resolve: (v: unknown) => void
  reject: (e: Error) => void
}

export interface ImagemPreparada {
  canvas: HTMLCanvasElement
  width: number
  height: number
}

let motor: Promise<Motor> | null = null

function suportaWorkerComWebGL(): boolean {
  try {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return false
    const c = new OffscreenCanvas(1, 1)
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

const PRAZO_WORKER_MS = 30000

function motorWorker(): MotorWorker {
  const worker = new Worker(new URL('./face.worker.ts', import.meta.url), { type: 'module' })
  const pendentes = new Map<number, Pendente>()
  let seq = 0
  let avisarVivo: () => void = () => {}
  const vivo = new Promise<void>((resolve, reject) => {
    avisarVivo = resolve
    setTimeout(() => reject(new Error('O reconhecimento em segundo plano não respondeu.')), PRAZO_WORKER_MS)
  })
  vivo.catch(() => {})
  worker.onmessage = ({ data }: MessageEvent<RespostaWorker>) => {
    if (data.tipo === 'vivo') {
      avisarVivo()
      return
    }
    const p = pendentes.get(data.id)
    if (!p) return
    pendentes.delete(data.id)
    if (data.ok) p.resolve(data.resultado)
    else p.reject(new Error(data.erro))
  }
  worker.onerror = (e) => {
    const erro = new Error(e.message || 'Falha no reconhecimento facial')
    pendentes.forEach((p) => p.reject(erro))
    pendentes.clear()
  }
  const chamar = <T,>(msg: Record<string, unknown>, transferir: Transferable[] = []) => new Promise<T>((resolve, reject) => {
    const id = ++seq
    pendentes.set(id, { resolve: resolve as (v: unknown) => void, reject })
    worker.postMessage({ ...msg, id }, transferir)
  })
  return {
    tipo: 'worker',
    carregar: async () => {
      await vivo
      return chamar<string>({ tipo: 'carregar' })
    },
    analisar: async (canvas, unico) => {
      const imagem = await createImageBitmap(canvas)
      return chamar<RostoAnalisado[]>({ tipo: 'analisar', imagem, unico }, [imagem])
    },
    encerrar: () => worker.terminate(),
  }
}

async function motorPagina(): Promise<Motor> {
  const [faceapi, core] = await Promise.all([import('@vladmandic/face-api'), import('./face-core')])
  await core.motorTf(faceapi).setBackend('webgl').catch(() => core.motorTf(faceapi).setBackend('cpu'))
  await core.motorTf(faceapi).ready()
  await core.carregarRedes(faceapi)
  return { tipo: 'pagina', analisar: (canvas: HTMLCanvasElement, unico: boolean) => core.analisar(faceapi, canvas, unico) }
}

function obterMotor(): Promise<Motor> {
  if (!motor) {
    motor = (async () => {
      if (suportaWorkerComWebGL()) {
        const w = motorWorker()
        try {
          await w.carregar()
          return w
        } catch (e) {
          console.warn('Reconhecimento em segundo plano indisponível; usando a página.', e)
          w.encerrar()
        }
      }
      return motorPagina()
    })()
    motor.catch(() => {
      motor = null
    })
  }
  return motor
}

export const carregarModelos = (): Promise<TipoMotor> => obterMotor().then((m) => m.tipo)

export async function prepararImagem(file: Blob, maxLado: number): Promise<ImagemPreparada> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Arquivo não é uma imagem válida.'))
      el.src = url
    })
    const escala = Math.min(1, maxLado / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * escala)
    canvas.height = Math.round(img.naturalHeight * escala)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return { canvas, width: canvas.width, height: canvas.height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function liberar(prep: ImagemPreparada | null | undefined): void {
  if (prep?.canvas) {
    prep.canvas.width = 0
    prep.canvas.height = 0
  }
}

export async function lerImagem(file: Blob, maxLado = 1280, qualidade = 0.85): Promise<{ dataUrl: string; width: number; height: number }> {
  const prep = await prepararImagem(file, maxLado)
  try {
    return { dataUrl: prep.canvas.toDataURL('image/jpeg', qualidade), width: prep.width, height: prep.height }
  } finally {
    liberar(prep)
  }
}

export async function descritorUnico(file: Blob): Promise<number[] | null> {
  const [m, prep] = await Promise.all([obterMotor(), prepararImagem(file, 800)])
  try {
    const r = await m.analisar(prep.canvas, true)
    return r[0]?.descritor ?? null
  } finally {
    liberar(prep)
  }
}

export async function detectarRostos(prep: ImagemPreparada): Promise<RostoAnalisado[]> {
  const m = await obterMotor()
  return m.analisar(prep.canvas, false)
}
