import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { gerarMiniatura } from './miniaturas.js'

async function fotoDataUrl(w: number, h: number): Promise<string> {
  const px = Buffer.alloc(w * h * 3)
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 3
      px[i] = (x * 7) % 256
      px[i + 1] = (y * 5) % 256
      px[i + 2] = (x + y) % 256
    }
  }
  const jpeg = await sharp(px, { raw: { width: w, height: h, channels: 3 } }).jpeg().toBuffer()
  return 'data:image/jpeg;base64,' + jpeg.toString('base64')
}

describe('Miniaturas (port do MiniaturasTest)', () => {
  it('reduz para no máximo 96px mantendo a proporção', async () => {
    const foto = await fotoDataUrl(320, 400)
    const mini = await gerarMiniatura(foto)
    expect(mini!.startsWith('data:image/jpeg;base64,')).toBe(true)
    const meta = await sharp(Buffer.from(mini!.slice(mini!.indexOf(',') + 1), 'base64')).metadata()
    expect(meta.height).toBe(96)
    expect(meta.width).toBe(77)
    expect(meta.format).toBe('jpeg')
    expect(mini!.length).toBeLessThan(foto.length / 3)
  })

  it('não amplia foto menor que 96px e põe fundo branco em PNG transparente', async () => {
    const png = await sharp({ create: { width: 40, height: 20, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .png()
      .toBuffer()
    const mini = await gerarMiniatura('data:image/png;base64,' + png.toString('base64'))
    const img = sharp(Buffer.from(mini!.slice(mini!.indexOf(',') + 1), 'base64'))
    const meta = await img.metadata()
    expect([meta.width, meta.height]).toEqual([40, 20])
    const { data } = await img.raw().toBuffer({ resolveWithObject: true })
    expect(data[0]).toBeGreaterThan(245)
  })

  it('retorna nulo para conteúdo inválido', async () => {
    expect(await gerarMiniatura('data:image/jpeg;base64,AAAA')).toBeNull()
    expect(await gerarMiniatura('texto qualquer')).toBeNull()
  })
})
