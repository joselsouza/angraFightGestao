import { Cron } from 'croner'
import type { Contexto } from './contexto.js'
import { anoMesDe } from './lib/data.js'
import { CobrancaService } from './modules/cobranca/service.js'
import { pingKeepAlive } from './modules/health/routes.js'
import { FinanceiroService } from './modules/financeiro/service.js'

/** Gera as mensalidades do mês (MensalidadeScheduler): na subida e no cron. */
export async function gerarMensalidadesDoMes(ctx: Contexto): Promise<void> {
  const financeiro = new FinanceiroService(ctx)
  const mes = anoMesDe(financeiro.hoje())
  if (!financeiro.cobravel(mes)) {
    ctx.log.info(`Mensalidades de ${mes} não geradas: a cobrança ainda não começou.`)
    return
  }
  try {
    ctx.log.info({ resultado: await financeiro.gerar(mes) }, 'Mensalidades geradas automaticamente')
  } catch (e) {
    ctx.log.error({ err: e }, 'Falha ao gerar mensalidades do mês')
  }
}

/** Confere no Asaas as mensalidades e cobranças em aberto (CobrancaScheduler). */
export async function sincronizarAsaas(ctx: Contexto): Promise<void> {
  if (!ctx.asaas.isConfigurado()) return
  try {
    ctx.log.info({ resultado: await new FinanceiroService(ctx).sincronizarAsaas() }, 'Mensalidades conferidas no Asaas')
    ctx.log.info({ resultado: await new CobrancaService(ctx).sincronizarTodas() }, 'Cobranças avulsas sincronizadas com o Asaas')
  } catch (e) {
    ctx.log.error({ err: e }, 'Falha ao sincronizar cobranças com o Asaas')
  }
}

/** Ping diário no banco (KeepAliveService.pingDiario). */
export async function keepAliveDiario(ctx: Contexto): Promise<void> {
  try {
    ctx.log.info(`Keep-alive Supabase OK em ${(await pingKeepAlive(ctx.db, 'backend')).toISOString()}`)
  } catch (e) {
    ctx.log.error({ err: e }, 'Falha no keep-alive do Supabase')
  }
}

/** Liga as tarefas agendadas (as expressões cron do Spring têm segundos: 6 campos). */
export function iniciarJobs(ctx: Contexto): Cron[] {
  const fuso = ctx.env.APP_TIMEZONE
  const jobs = [
    new Cron(ctx.env.APP_FINANCEIRO_CRON_GERAR_MENSALIDADES, { timezone: fuso, protect: true }, () => gerarMensalidadesDoMes(ctx)),
    new Cron(ctx.env.ASAAS_CRON_SINCRONIZAR, { timezone: fuso, protect: true }, () => sincronizarAsaas(ctx)),
    new Cron(ctx.env.APP_KEEP_ALIVE_CRON, { timezone: fuso, protect: true }, () => keepAliveDiario(ctx)),
  ]
  void gerarMensalidadesDoMes(ctx)
  return jobs
}
