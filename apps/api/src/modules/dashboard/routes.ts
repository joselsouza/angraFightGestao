import { Router } from 'express'
import type { Contexto } from '../../contexto.js'
import { anoMesDe, dataParaBanco, somarDias } from '../../lib/data.js'
import { FinanceiroService } from '../financeiro/service.js'
import { GraduacaoService } from '../graduacao/service.js'
import { PresencaService } from '../presenca/service.js'

export function rotasDashboard(ctx: Contexto): Router {
  const r = Router()
  const financeiro = new FinanceiroService(ctx)
  const graduacao = new GraduacaoService(ctx.db)
  const presencas = new PresencaService(ctx.db, ctx.env.APP_RECONHECIMENTO_DISTANCIA_MAXIMA)

  r.get('/api/dashboard', async (_req, res) => {
    const hoje = financeiro.hoje()
    const noDia = await ctx.db.presencas.findMany({
      where: { data: dataParaBanco(hoje) },
      distinct: ['aluno_id'],
      select: { aluno_id: true },
    })
    res.json({
      alunosAtivos: await ctx.db.alunos.count({ where: { ativo: true } }),
      bolsistas: await ctx.db.alunos.count({ where: { ativo: true, planos: { tipo: 'BOLSISTA' } } }),
      presencasHoje: noDia.length,
      aptosGraduacao: (await graduacao.status(true)).length,
      inadimplentes: await financeiro.contarAlunosInadimplentes(),
      financeiroMes: await financeiro.resumo(anoMesDe(hoje)),
      presencasUltimos14Dias: await presencas.totaisPorDia(somarDias(hoje, -13), hoje),
    })
  })

  return r
}
