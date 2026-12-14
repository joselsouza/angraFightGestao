import { ORIGENS_PRESENCA } from '@angrafight/shared'
import { Router } from 'express'
import type { Contexto } from '../../contexto.js'
import { idDoCaminho, parametroData, parametroId } from '../../lib/http.js'
import {
  booleanoPrimitivo,
  data,
  enumeracao,
  inteiro,
  lerCorpo,
  lista,
  numero,
  numeroObrigatorio,
  objeto,
} from '../../lib/validacao.js'
import { PresencaService, type ReconhecimentoRequest, type SalvarPresencaRequest } from './service.js'

const ItemPresenca = objeto({
  alunoId: inteiro({ naoNulo: true }),
  origem: enumeracao(ORIGENS_PRESENCA),
  confianca: numero(),
})

const SalvarSchema = objeto({
  data: data({ naoNulo: true }),
  turmaId: inteiro({ naoNulo: true, msgNaoNulo: 'Escolha a turma da chamada.' }),
  horarioId: inteiro(),
  itens: lista(ItemPresenca, { naoNulo: true, max: 500 }),
  removerAusentes: booleanoPrimitivo(),
})

const ReconhecimentoSchema = objeto({
  data: data(),
  turmaId: inteiro(),
  rostos: lista(lista(numeroObrigatorio()), { naoVazio: true, max: 100 }),
})

export function rotasPresencas(ctx: Contexto): Router {
  const r = Router()
  const service = new PresencaService(ctx.db, ctx.env.APP_RECONHECIMENTO_DISTANCIA_MAXIMA, ctx.env.APP_PRESENCA_INICIO)

  r.get('/api/presencas', async (req, res) => {
    const inicio = parametroData(req, 'inicio')
    const fim = parametroData(req, 'fim')
    const turmaId = parametroId(req, 'turmaId')
    res.json(await service.listar(inicio, fim, turmaId))
  })

  r.post('/api/presencas/salvar', async (req, res) => {
    const corpo = lerCorpo(SalvarSchema, req.body) as SalvarPresencaRequest
    res.json(await service.salvar(corpo))
  })

  r.delete('/api/presencas/:id', async (req, res) => {
    await service.remover(idDoCaminho(req))
    res.status(204).end()
  })

  r.post('/api/presencas/reconhecimento', async (req, res) => {
    const corpo = lerCorpo(ReconhecimentoSchema, req.body) as ReconhecimentoRequest
    res.json(await service.reconhecer(corpo))
  })

  return r
}
