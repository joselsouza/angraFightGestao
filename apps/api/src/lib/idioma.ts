import { AsyncLocalStorage } from 'node:async_hooks'
import type { RequestHandler } from 'express'

/**
 * Idioma das mensagens de validação, escolhido como o Spring faz pelo Accept-Language:
 * sem cabeçalho → idioma padrão do servidor (pt); "pt-*" → português; qualquer outro (inclusive
 * "*", que o fetch envia) → inglês, o pacote base do Hibernate Validator.
 */
export type Idioma = 'pt' | 'en'

const armazenamento = new AsyncLocalStorage<Idioma>()

export function idiomaDoCabecalho(cabecalho: string | undefined, padrao: Idioma = 'pt'): Idioma {
  if (!cabecalho || cabecalho.trim() === '') return padrao
  const preferido = cabecalho
    .split(',')
    .map((parte, i) => {
      const [tag, ...params] = parte.trim().split(';')
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
      return { tag: (tag ?? '').toLowerCase(), q: q ? Number(q.slice(2)) : 1, i }
    })
    .filter((x) => x.tag && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i)[0]
  if (!preferido) return padrao
  return preferido.tag.startsWith('pt') ? 'pt' : 'en'
}

export function middlewareIdioma(padrao: Idioma = 'pt'): RequestHandler {
  return (req, _res, next) => {
    armazenamento.run(idiomaDoCabecalho(req.headers['accept-language'], padrao), next)
  }
}

export function idiomaAtual(): Idioma {
  return armazenamento.getStore() ?? 'pt'
}
