/** Casamento rosto → aluno pela distância euclidiana entre vetores faciais (FaceMatcher do Java). */

export interface Candidato {
  alunoId: bigint
  descritor: number[]
}

export interface Match {
  indiceRosto: number
  alunoId: bigint
  distancia: number
}

export interface Resultado {
  matches: Match[]
  rostosNaoReconhecidos: number[]
}

export function confianca(distancia: number, distanciaMaxima: number): number {
  return Math.max(0, Math.min(1, 1 - distancia / distanciaMaxima))
}

export function distancia(a: number[], b: number[]): number {
  if (a.length !== b.length) return Number.MAX_VALUE
  let soma = 0
  for (let i = 0; i < a.length; i++) {
    const d = a[i]! - b[i]!
    soma += d * d
  }
  return Math.sqrt(soma)
}

/**
 * Pares (rosto, candidato) dentro do limite, do mais próximo ao mais distante (ordenação estável,
 * como o List.sort do Java); cada rosto e cada aluno entra em no máximo um par.
 */
export function casar(rostos: number[][], candidatos: Candidato[], distanciaMaxima: number): Resultado {
  const pares: { rosto: number; candidato: number; distancia: number }[] = []
  rostos.forEach((rosto, r) => {
    candidatos.forEach((c, ci) => {
      const d = distancia(rosto, c.descritor)
      if (d <= distanciaMaxima) pares.push({ rosto: r, candidato: ci, distancia: d })
    })
  })
  pares.sort((a, b) => a.distancia - b.distancia)

  const rostosUsados = new Set<number>()
  const candidatosUsados = new Set<number>()
  const matches: Match[] = []
  for (const p of pares) {
    if (rostosUsados.has(p.rosto) || candidatosUsados.has(p.candidato)) continue
    rostosUsados.add(p.rosto)
    candidatosUsados.add(p.candidato)
    matches.push({ indiceRosto: p.rosto, alunoId: candidatos[p.candidato]!.alunoId, distancia: p.distancia })
  }
  matches.sort((a, b) => a.indiceRosto - b.indiceRosto)
  const rostosNaoReconhecidos = rostos.map((_, i) => i).filter((i) => !rostosUsados.has(i))
  return { matches, rostosNaoReconhecidos }
}
