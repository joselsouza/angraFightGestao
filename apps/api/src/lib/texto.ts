/** String.compareToIgnoreCase do Java (compara caractere a caractere, sem levar em conta a caixa). */
export function compararIgnorandoCaixa(a: string, b: string): number {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) {
    let c1 = a[i]!
    let c2 = b[i]!
    if (c1 !== c2) {
      c1 = c1.toUpperCase()
      c2 = c2.toUpperCase()
      if (c1 !== c2) {
        c1 = c1.toLowerCase()
        c2 = c2.toLowerCase()
        if (c1 !== c2) return c1.charCodeAt(0) - c2.charCodeAt(0)
      }
    }
  }
  return a.length - b.length
}

/** Mantém só os dígitos. */
export function digitos(s: string | null | undefined): string {
  return (s ?? '').replace(/\D/g, '')
}

export function vazio(s: string | null | undefined): boolean {
  return s === null || s === undefined || s.trim() === ''
}
