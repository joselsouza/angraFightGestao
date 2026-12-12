import sharp from 'sharp'
import type { Contexto } from '../../contexto.js'

/** Lado máximo da miniatura (igual ao Miniaturas.LADO do Java). */
export const LADO = 96
const QUALIDADE = 80

/**
 * Gera a miniatura (JPEG ~96px, fundo branco, qualidade 0.8) a partir de uma foto em data URL.
 * Devolve null se a foto não for uma imagem legível (como o Java).
 */
export async function gerarMiniatura(fotoDataUrl: string): Promise<string | null> {
  try {
    const virgula = fotoDataUrl.indexOf(',')
    if (!fotoDataUrl.startsWith('data:image') || virgula < 0) return null
    const bytes = Buffer.from(fotoDataUrl.slice(virgula + 1), 'base64')
    const imagem = sharp(bytes, { failOn: 'error' })
    const meta = await imagem.metadata()
    if (!meta.width || !meta.height) return null
    const escala = Math.min(1, LADO / Math.max(meta.width, meta.height))
    const w = Math.max(1, Math.round(meta.width * escala))
    const h = Math.max(1, Math.round(meta.height * escala))
    const saida = await imagem
      .resize(w, h, { fit: 'fill', kernel: 'lanczos3' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: QUALIDADE })
      .toBuffer()
    return 'data:image/jpeg;base64,' + saida.toString('base64')
  } catch {
    return null
  }
}

/** MiniaturaBackfill: na subida, gera as miniaturas que faltam. */
export async function gerarMiniaturasFaltantes(ctx: Contexto): Promise<void> {
  try {
    const pendentes = await ctx.db.alunos.findMany({
      where: { foto: { not: null }, foto_miniatura: null },
      select: { id: true, foto: true },
    })
    let geradas = 0
    for (const p of pendentes) {
      const mini = p.foto ? await gerarMiniatura(p.foto) : null
      if (mini) {
        await ctx.db.alunos.update({ where: { id: p.id }, data: { foto_miniatura: mini } })
        geradas++
      }
    }
    if (pendentes.length) ctx.log.info(`Miniaturas geradas: ${geradas} de ${pendentes.length}`)
  } catch (e) {
    ctx.log.error({ err: e }, 'Falha ao gerar miniaturas')
  }
}
