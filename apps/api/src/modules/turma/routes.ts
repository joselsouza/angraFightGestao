import { Router } from 'express'
import type { Contexto } from '../../contexto.js'
import { idDoCaminho } from '../../lib/http.js'
import {
  booleano,
  hora,
  inteiro,
  inteiroObrigatorio,
  lerCorpo,
  lista,
  objeto,
  texto,
  textoObrigatorio,
} from '../../lib/validacao.js'
import { TurmaService, type HorarioDto } from './service.js'

const HorarioSchema = objeto({
  id: inteiro(),
  diaSemana: inteiroObrigatorio({ min: 1, max: 7 }),
  inicio: hora({ naoNulo: true }),
  fim: hora({ naoNulo: true }),
})

const TurmaRequest = objeto({
  nome: textoObrigatorio({ max: 80 }),
  professor: texto({ max: 120 }),
  descricao: texto({ max: 255 }),
  ativo: booleano(),
  horarios: lista(HorarioSchema, { max: 50, itemNaoNulo: true }),
})

function lerTurma(corpo: unknown) {
  const r = lerCorpo(TurmaRequest, corpo)
  return { ...r, horarios: r.horarios as (HorarioDto | null)[] | null }
}

export function rotasTurmas(ctx: Contexto): Router {
  const r = Router()
  const service = new TurmaService(ctx.db)

  r.get('/api/turmas', async (_req, res) => {
    res.json(await service.listar())
  })

  r.post('/api/turmas', async (req, res) => {
    res.status(201).json(await service.criar(lerTurma(req.body)))
  })

  r.put('/api/turmas/:id', async (req, res) => {
    const id = idDoCaminho(req)
    res.json(await service.atualizar(id, lerTurma(req.body)))
  })

  r.delete('/api/turmas/:id', async (req, res) => {
    await service.remover(idDoCaminho(req))
    res.status(204).end()
  })

  /** Portal do aluno: turmas ativas com a grade de horários. */
  r.get('/api/aluno/turmas', async (_req, res) => {
    res.json(await service.listarAtivas())
  })

  return r
}
