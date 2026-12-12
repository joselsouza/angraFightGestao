/** Normalização e comparação das respostas Java × Node. */

const RE_DATA_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?([+-]\d{2}:\d{2}|Z)$/

export interface Resposta {
  status: number
  tipo: 'json' | 'problema' | 'texto' | 'vazio'
  corpo: unknown
  cabecalhos: Record<string, string>
}

/** Troca o que é legitimamente diferente entre os dois back-ends por marcadores estáveis. */
export function normalizar(v: unknown, chave = ''): unknown {
  if (Array.isArray(v)) return v.map((x) => normalizar(x))
  if (v && typeof v === 'object') {
    const r: Record<string, unknown> = {}
    for (const k of Object.keys(v).sort()) r[k] = normalizar((v as Record<string, unknown>)[k], k)
    return r
  }
  if (typeof v === 'string') {
    if (chave === 'token' || chave === 'valor' && v.split('.').length === 3) return '<token>'
    if (chave === 'timestamp') return '<timestamp>'
    if (chave === 'chavePublica' && /^B[A-Za-z0-9_-]{86}$/.test(v)) return '<chave-vapid>'
    if (RE_DATA_HORA.test(v)) return '<data-hora>'
    if (v.startsWith('data:image/jpeg;base64,')) return '<jpeg>'
    if (chave === 'detail' && v.includes('; ')) return v.split('; ').sort().join('; ')
  }
  return v
}

export function normalizarCabecalho(nome: string, valor: string): string {
  if (nome === 'www-authenticate') return valor.replace(/resource_metadata="[^"]*"/, 'resource_metadata="<url>"')
  return valor
}

/** Lista as diferenças entre dois valores já normalizados, com o caminho de cada uma. */
export function diferencas(a: unknown, b: unknown, caminho = '$'): string[] {
  if (a === b) return []
  if (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9) return []
  if (Array.isArray(a) && Array.isArray(b)) {
    const out: string[] = []
    if (a.length !== b.length) out.push(`${caminho}: tamanho ${a.length} (Java) ≠ ${b.length} (Node)`)
    for (let i = 0; i < Math.min(a.length, b.length); i++) out.push(...diferencas(a[i], b[i], `${caminho}[${i}]`))
    return out
  }
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const out: string[] = []
    const chaves = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const k of [...chaves].sort()) {
      const ra = a as Record<string, unknown>
      const rb = b as Record<string, unknown>
      if (!(k in ra)) out.push(`${caminho}.${k}: só no Node (${JSON.stringify(rb[k])})`)
      else if (!(k in rb)) out.push(`${caminho}.${k}: só no Java (${JSON.stringify(ra[k])})`)
      else out.push(...diferencas(ra[k], rb[k], `${caminho}.${k}`))
    }
    return out
  }
  return [`${caminho}: ${JSON.stringify(a)} (Java) ≠ ${JSON.stringify(b)} (Node)`]
}

/** Ordena uma lista pela forma serializada de cada item (para comparar como multiconjunto). */
export function semOrdem(v: unknown): unknown {
  if (!Array.isArray(v)) return v
  return [...v].sort((a, b) => {
    const [x, y] = [JSON.stringify(a), JSON.stringify(b)]
    return x < y ? -1 : x > y ? 1 : 0
  })
}
