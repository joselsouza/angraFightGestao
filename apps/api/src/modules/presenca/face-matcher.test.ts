import { describe, expect, it } from 'vitest'
import { casar, confianca } from './face-matcher.js'

const vetor = (base: number) => Array<number>(128).fill(base)

describe('FaceMatcher (port do FaceMatcherTest)', () => {
  it('casa cada rosto com o aluno mais próximo', () => {
    const candidatos = [
      { alunoId: 1n, descritor: vetor(0.1) },
      { alunoId: 2n, descritor: vetor(0.3) },
    ]
    const r = casar([vetor(0.301), vetor(0.102), vetor(0.9)], candidatos, 0.5)
    expect(r.matches).toHaveLength(2)
    expect(r.matches[0]!.alunoId).toBe(2n)
    expect(r.matches[1]!.alunoId).toBe(1n)
    expect(r.rostosNaoReconhecidos).toEqual([2])
  })

  it('aluno não é marcado por dois rostos', () => {
    const r = casar([vetor(0.105), vetor(0.101)], [{ alunoId: 1n, descritor: vetor(0.1) }], 0.5)
    expect(r.matches).toHaveLength(1)
    expect(r.matches[0]!.indiceRosto).toBe(1)
    expect(r.rostosNaoReconhecidos).toEqual([0])
    expect(confianca(r.matches[0]!.distancia, 0.5)).toBeGreaterThan(0.9)
  })

  it('vetores de tamanhos diferentes nunca casam', () => {
    const r = casar([[0.1, 0.1]], [{ alunoId: 1n, descritor: vetor(0.1) }], 0.5)
    expect(r.matches).toEqual([])
    expect(r.rostosNaoReconhecidos).toEqual([0])
  })
})
