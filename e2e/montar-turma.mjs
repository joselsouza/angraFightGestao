/* global process, URL */
// Junta três retratos numa "foto da turma". Uso: node e2e/montar-turma.mjs <pasta>
import { createRequire } from 'node:module'
const sharp = createRequire(new URL('../apps/api/package.json', import.meta.url))('sharp')
const dir = `${process.argv[2]}/`
const partes = await Promise.all(
  ['obama-2009.jpg', 'biden.jpg', 'harris.jpg'].map((n) => sharp(dir + n).resize({ height: 700 }).toBuffer({ resolveWithObject: true })),
)
let x = 0
const camadas = partes.map((p) => {
  const c = { input: p.data, left: x, top: 0 }
  x += p.info.width
  return c
})
await sharp({ create: { width: x, height: 700, channels: 3, background: '#222' } }).composite(camadas).jpeg({ quality: 88 }).toFile(`${dir}turma.jpg`)
