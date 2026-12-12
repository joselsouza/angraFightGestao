import { FAIXAS, ordemFaixa, TIPOS_PLANO, type Faixa } from '@angrafight/shared'
import { Router } from 'express'
import type { Contexto } from '../../contexto.js'
import type { Db } from '../../db.js'
import { NaoEncontradoException } from '../../lib/erros.js'
import { idDoCaminho } from '../../lib/http.js'
import { dec, num } from '../../lib/json.js'
import {
  booleano,
  enumeracao,
  enumeracaoObrigatoria,
  lerCorpo,
  lista,
  numero,
  objeto,
  texto,
  textoObrigatorio,
} from '../../lib/validacao.js'

const PlanoRequest = objeto({
  nome: textoObrigatorio(),
  tipo: enumeracaoObrigatoria(TIPOS_PLANO),
  valor: numero({ minDecimal: '0.00' }),
  descricao: texto(),
  ativo: booleano(),
  faixas: lista(enumeracao(FAIXAS)),
})

/** Faixas em ordem de graduação, sem repetir (EnumSet do Java). */
export function faixasOrdenadas(faixas: string[]): Faixa[] {
  return [...new Set(faixas as Faixa[])].sort((a, b) => ordemFaixa(a) - ordemFaixa(b))
}

async function planoResponse(db: Db, id: bigint) {
  const p = await db.planos.findUniqueOrThrow({ where: { id }, include: { plano_faixas: true } })
  const alunosAtivos = await db.alunos.count({ where: { plano_id: id, ativo: true } })
  return {
    id: num(p.id),
    nome: p.nome,
    tipo: p.tipo,
    valor: dec(p.valor),
    descricao: p.descricao,
    ativo: p.ativo,
    alunosAtivos,
    faixas: faixasOrdenadas(p.plano_faixas.map((f) => f.faixa)),
  }
}

export function rotasPlanos(ctx: Contexto): Router {
  const r = Router()
  const { db } = ctx

  r.get('/api/planos', async (_req, res) => {
    const todos = await db.planos.findMany({ orderBy: [{ ativo: 'desc' }, { nome: 'asc' }], select: { id: true } })
    res.json(await Promise.all(todos.map((p) => planoResponse(db, p.id))))
  })

  async function salvar(id: bigint | null, corpo: unknown) {
    const req = lerCorpo(PlanoRequest, corpo)
    const faixas = [...new Set((req.faixas ?? []).filter((f): f is Faixa => f !== null))]
    const dados = {
      nome: req.nome.trim(),
      tipo: req.tipo,
      valor: req.tipo === 'BOLSISTA' || req.valor === null ? 0 : req.valor,
      descricao: req.descricao,
      ...(req.ativo !== null ? { ativo: req.ativo } : {}),
    }
    return db.$transaction(async (tx) => {
      let planoId: bigint
      if (id === null) {
        planoId = (await tx.planos.create({ data: dados })).id
      } else {
        if (!(await tx.planos.findUnique({ where: { id } }))) throw new NaoEncontradoException('Plano', id)
        planoId = (await tx.planos.update({ where: { id }, data: dados })).id
        await tx.plano_faixas.deleteMany({ where: { plano_id: id } })
      }
      if (faixas.length) {
        await tx.plano_faixas.createMany({ data: faixas.map((faixa) => ({ plano_id: planoId, faixa })) })
      }
      return planoId
    })
  }

  r.post('/api/planos', async (req, res) => {
    const id = await salvar(null, req.body)
    res.status(201).json(await planoResponse(db, id))
  })

  r.put('/api/planos/:id', async (req, res) => {
    const id = idDoCaminho(req)
    await salvar(id, req.body)
    res.json(await planoResponse(db, id))
  })

  r.delete('/api/planos/:id', async (req, res) => {
    const id = idDoCaminho(req)
    const p = await db.planos.findUnique({ where: { id } })
    if (!p) throw new NaoEncontradoException('Plano', id)
    if ((await db.alunos.count({ where: { plano_id: id } })) > 0) {
      await db.planos.update({ where: { id }, data: { ativo: false } })
    } else {
      await db.planos.delete({ where: { id } })
    }
    res.status(204).end()
  })

  return r
}
