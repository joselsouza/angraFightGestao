import { FAIXAS, type Faixa } from '@angrafight/shared'
import { Router } from 'express'
import type { Contexto } from '../../contexto.js'
import { ErroPadrao } from '../../lib/erros.js'
import { idDoCaminho, parametro, parametroId } from '../../lib/http.js'
import {
  data,
  enumeracaoObrigatoria,
  inteiro,
  inteiroPrimitivo,
  lerCorpo,
  objeto,
  texto,
} from '../../lib/validacao.js'
import { GraduacaoService, type GraduarRequest, type RegraRequest } from './service.js'

const RegraSchema = objeto({
  presencasMinimas: inteiroPrimitivo({ min: 0, max: 1000 }),
  mesesMinimos: inteiroPrimitivo({ min: 0, max: 240 }),
  mesesMinimosGrau: inteiro({ min: 0, max: 240 }),
})

const ExameSchema = objeto({ dataExame: data() })

const GraduarSchema = objeto({
  alunoId: inteiro({ naoNulo: true }),
  faixaNova: enumeracaoObrigatoria(FAIXAS),
  grausNova: inteiroPrimitivo({ min: 0, max: 6 }),
  data: data(),
  observacao: texto(),
})

/** @RequestParam(defaultValue = "false") boolean. */
function booleanoPadraoFalso(v: string | undefined): boolean {
  if (v === undefined || v === '') return false
  const s = v.toLowerCase()
  if (['true', 'on', 'yes', '1'].includes(s)) return true
  if (['false', 'off', 'no', '0'].includes(s)) return false
  throw new ErroPadrao(400)
}

export function rotasGraduacao(ctx: Contexto): Router {
  const r = Router()
  const service = new GraduacaoService(ctx.db)

  r.get('/api/graduacao/regras', async (_req, res) => {
    res.json(await service.listarRegras())
  })

  r.put('/api/graduacao/regras/:faixa', async (req, res) => {
    const faixa = String(req.params.faixa)
    if (!(FAIXAS as readonly string[]).includes(faixa)) throw new ErroPadrao(400)
    const corpo = lerCorpo(RegraSchema, req.body) as RegraRequest
    res.json(await service.salvarRegra(faixa as Faixa, corpo))
  })

  r.get('/api/graduacao/status', async (req, res) => {
    res.json(await service.status(booleanoPadraoFalso(parametro(req, 'somenteAptos'))))
  })

  r.get('/api/graduacao/status/aluno/:alunoId', async (req, res) => {
    res.json(await service.statusDoAluno(idDoCaminho(req, 'alunoId')))
  })

  r.put('/api/graduacao/:alunoId/exame', async (req, res) => {
    const alunoId = idDoCaminho(req, 'alunoId')
    const corpo = lerCorpo(ExameSchema, req.body)
    res.json(await service.agendarExame(alunoId, corpo.dataExame))
  })

  r.post('/api/graduacao', async (req, res) => {
    const corpo = lerCorpo(GraduarSchema, req.body) as GraduarRequest
    res.status(201).json(await service.graduar(corpo))
  })

  r.get('/api/graduacao/historico', async (req, res) => {
    res.json(await service.historico(parametroId(req, 'alunoId')))
  })

  return r
}
