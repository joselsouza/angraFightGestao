import { describe, expect, it } from 'vitest'
import {
  booleanoPrimitivo,
  data,
  enumeracao,
  inteiroPrimitivo,
  lerCorpo,
  lista,
  numero,
  objeto,
  objetoOpcional,
  texto,
  textoObrigatorio,
} from './validacao.js'

const S = objeto({
  nome: textoObrigatorio({ max: 5 }),
  apelido: texto(),
  idade: inteiroPrimitivo({ min: 0 }),
  ativo: booleanoPrimitivo(),
  valor: numero({ positivo: true }),
  faixa: enumeracao(['BRANCA', 'AZUL'] as const),
  nascimento: data(),
  ids: lista(numero()),
  endereco: objetoOpcional({ rua: textoObrigatorio() }),
})

describe('validação no estilo Spring/Jackson', () => {
  it('campos ausentes viram null e primitivos viram 0/false', () => {
    expect(lerCorpo(S, { nome: 'Ana' })).toEqual({
      nome: 'Ana',
      apelido: null,
      idade: 0,
      ativo: false,
      valor: null,
      faixa: null,
      nascimento: null,
      ids: null,
      endereco: null,
    })
  })

  it('aceita números em texto (coerção do Jackson) e ignora campos desconhecidos', () => {
    const r = lerCorpo(S, { nome: 'Ana', idade: '7', valor: '10.5', extra: 1, ids: [1, '2'] })
    expect(r).toMatchObject({ idade: 7, valor: 10.5, ids: [1, 2] })
    expect(r).not.toHaveProperty('extra')
  })

  it('erro de tipo, enum desconhecido ou data inválida → formato inválido', () => {
    for (const corpo of [
      { nome: 'Ana', idade: 'sete' },
      { nome: 'Ana', faixa: 'ROSA' },
      { nome: 'Ana', nascimento: '2026-02-30' },
      { nome: 'Ana', ids: 'x' },
      { nome: 'Ana', endereco: 'rua' },
      'texto',
      null,
    ]) {
      expect(() => lerCorpo(S, corpo)).toThrow('Dados enviados em formato inválido.')
    }
  })

  it('regras violadas → "campo: mensagem" separadas por "; "', () => {
    expect(() => lerCorpo(S, { nome: ' ', valor: -1 })).toThrow(
      'nome: não deve estar em branco; valor: deve ser maior que 0',
    )
    expect(() => lerCorpo(S, { nome: 'abcdef' })).toThrow('nome: tamanho deve ser entre 0 e 5')
    expect(() => lerCorpo(S, { nome: 'Ana', endereco: {} })).toThrow('endereco.rua: não deve estar em branco')
    const L = objeto({ itens: lista(objeto({ n: numero({ positivo: true }) })) })
    expect(() => lerCorpo(L, { itens: [{ n: 1 }, { n: 0 }] })).toThrow('itens[1].n: deve ser maior que 0')
  })
})
