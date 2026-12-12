import type * as FaceApiNs from '@vladmandic/face-api'

/** O módulo face-api (carregado sob demanda na página ou no worker). */
export type FaceApi = typeof FaceApiNs
type Tf = FaceApi['tf']
type Tensor3D = FaceApiNs.tf.Tensor3D
type Tensor4D = FaceApiNs.tf.Tensor4D

export const LADO = { turma: 1600, unico: 800 } as const

const OPCOES = {
  turma: { inputSize: 704, scoreThreshold: 0.3 },
  unico: { inputSize: 416, scoreThreshold: 0.5 },
} as const

/** Imagem de entrada: ImageBitmap (worker) ou canvas (página). */
export type ImagemEntrada = ImageBitmap | HTMLCanvasElement | OffscreenCanvas

export interface Caixa {
  x: number
  y: number
  w: number
  h: number
}

export interface RostoAnalisado {
  descritor: number[]
  box: Caixa
}

function criarCanvas(lado: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(lado, lado)
  const c = document.createElement('canvas')
  c.width = lado
  c.height = lado
  return c
}

function quadroFixo(faceapi: FaceApi, imagem: ImagemEntrada | null, lado: number): { tensor: Tensor3D; escala: number } {
  const canvas = criarCanvas(lado)
  const g = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
  g.fillStyle = '#000'
  g.fillRect(0, 0, lado, lado)
  const escala = imagem ? Math.min(1, lado / Math.max(imagem.width, imagem.height)) : 1
  if (imagem) g.drawImage(imagem, 0, 0, Math.round(imagem.width * escala), Math.round(imagem.height * escala))
  return { tensor: faceapi.tf.browser.fromPixels(canvas as HTMLCanvasElement), escala }
}

function recortarNaBorda(box: { x: number; y: number; width: number; height: number }, lado: number): Caixa {
  const x = Math.max(box.x, 0)
  const y = Math.max(box.y, 0)
  const w = Math.min(box.x + box.width - x, lado - x)
  const h = Math.min(box.y + box.height - y, lado - y)
  return { x: Math.floor(x), y: Math.floor(y), w: Math.floor(w), h: Math.floor(h) }
}

const comoBox = (c: Caixa) => ({ x: c.x, y: c.y, width: c.w, height: c.h })

/** Recorte quadrado com a mesma geometria do face-api (preenchimento em preto fora do rosto). */
function recorteQuadrado(tf: Tf, img4: Tensor4D, lado: number, caixa: Caixa, tamanho: number) {
  const s = Math.max(caixa.w, caixa.h)
  const diff = s - Math.min(caixa.w, caixa.h)
  const antes = diff - Math.round(diff * 0.5)
  const preencheLargura = caixa.h > caixa.w
  const ox = preencheLargura ? caixa.x - antes : caixa.x
  const oy = preencheLargura ? caixa.y : caixa.y - antes
  const den = lado - 1
  const passo = (s * (tamanho - 1)) / (tamanho * den)
  const y1 = oy / den
  const x1 = ox / den
  const cx0 = caixa.x - ox
  const cy0 = caixa.y - oy
  const mascara = new Float32Array(tamanho * tamanho)
  for (let i = 0; i < tamanho; i++) {
    const sy = (i * s) / tamanho
    if (sy < cy0 || sy >= cy0 + caixa.h) continue
    for (let j = 0; j < tamanho; j++) {
      const sx = (j * s) / tamanho
      if (sx >= cx0 && sx < cx0 + caixa.w) mascara[i * tamanho + j] = 1
    }
  }
  const geometria = { ox, oy, s }
  const tensor = tf.tidy(() => {
    const recorte = tf.image.cropAndResize(
      img4,
      tf.tensor2d([[y1, x1, y1 + passo, x1 + passo]]),
      tf.tensor1d([0], 'int32'),
      [tamanho, tamanho],
      'bilinear',
      0,
    )
    return tf.reshape(tf.mul(recorte, tf.tensor4d(mascara, [1, tamanho, tamanho, 1])), [tamanho, tamanho, 3]) as Tensor3D
  })
  return { tensor, geometria }
}

async function caixaAlinhada(faceapi: FaceApi, img4: Tensor4D, lado: number, caixa: Caixa) {
  const { tensor, geometria } = recorteQuadrado(faceapi.tf, img4, lado, caixa, 112)
  try {
    const marcos = (await faceapi.nets.faceLandmark68Net.detectLandmarks(tensor)) as FaceApiNs.FaceLandmarks68
    const { ox, oy, s } = geometria
    const relativos = marcos.positions.map(
      (p) => new faceapi.Point((ox + (p.x * s) / 112) / lado, (oy + (p.y * s) / 112) / lado),
    )
    return new faceapi.FaceLandmarks68(relativos, { width: lado, height: lado }).align(null, { useDlibAlignment: true })
  } finally {
    tensor.dispose()
  }
}

async function descritor(faceapi: FaceApi, img4: Tensor4D, lado: number, caixa: Caixa) {
  const { tensor } = recorteQuadrado(faceapi.tf, img4, lado, caixa, 150)
  try {
    return (await faceapi.nets.faceRecognitionNet.computeFaceDescriptor(tensor)) as Float32Array
  } finally {
    tensor.dispose()
  }
}

export async function analisar(faceapi: FaceApi, imagem: ImagemEntrada, unico: boolean): Promise<RostoAnalisado[]> {
  const { tf } = faceapi
  const lado = unico ? LADO.unico : LADO.turma
  const { tensor, escala } = quadroFixo(faceapi, imagem, lado)
  const img4 = tf.tidy(() => tf.cast(tf.expandDims(tensor, 0), 'float32')) as Tensor4D
  try {
    let deteccoes = await faceapi.detectAllFaces(tensor, new faceapi.TinyFaceDetectorOptions(unico ? OPCOES.unico : OPCOES.turma))
    if (unico) deteccoes = deteccoes.sort((a, b) => b.score - a.score).slice(0, 1)
    const resultados: RostoAnalisado[] = []
    for (const det of deteccoes) {
      const caixa = recortarNaBorda(det.box, lado)
      if (caixa.w <= 0 || caixa.h <= 0) continue
      const alinhada = recortarNaBorda(await caixaAlinhada(faceapi, img4, lado, caixa), lado)
      if (alinhada.w <= 0 || alinhada.h <= 0) continue
      const d = await descritor(faceapi, img4, lado, alinhada)
      resultados.push({
        descritor: Array.from(d),
        box: { x: det.box.x / escala, y: det.box.y / escala, w: det.box.width / escala, h: det.box.height / escala },
      })
    }
    return resultados
  } finally {
    img4.dispose()
    tensor.dispose()
  }
}

export async function carregarRedes(faceapi: FaceApi, base = '/models'): Promise<void> {
  await Promise.all([
    faceapi.nets.tinyFaceDetector.loadFromUri(base),
    faceapi.nets.faceLandmark68Net.loadFromUri(base),
    faceapi.nets.faceRecognitionNet.loadFromUri(base),
  ])
  const { tf } = faceapi
  // aquece os dois tamanhos de entrada (evita a primeira análise lenta)
  for (const tipo of ['unico', 'turma'] as const) {
    const { tensor } = quadroFixo(faceapi, null, LADO[tipo])
    const img4 = tf.tidy(() => tf.cast(tf.expandDims(tensor, 0), 'float32')) as Tensor4D
    try {
      await faceapi.detectAllFaces(tensor, new faceapi.TinyFaceDetectorOptions(OPCOES[tipo]))
      const caixa = { x: 100, y: 100, w: 120, h: 150 }
      await caixaAlinhada(faceapi, img4, LADO[tipo], caixa)
      await descritor(faceapi, img4, LADO[tipo], caixa)
    } finally {
      img4.dispose()
      tensor.dispose()
    }
  }
}

export { comoBox }

/** Funções do motor do TensorFlow.js que as declarações do face-api não expõem. */
interface MotorTf {
  setBackend(nome: string): Promise<boolean>
  ready(): Promise<void>
  getBackend(): string
}

export const motorTf = (faceapi: FaceApi): MotorTf => faceapi.tf as unknown as MotorTf
