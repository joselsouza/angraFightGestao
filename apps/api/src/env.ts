import { z } from 'zod'

/**
 * Configuração da API, lida das variáveis de ambiente. Mesmos nomes e padrões do
 * application.yml do back-end Java.
 */
const opcional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined))

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8080),
  DB_URL: opcional,
  SUPABASE_DB_URL: opcional,
  DB_USER: opcional,
  SUPABASE_DB_USER: opcional,
  DB_PASSWORD: opcional,
  SUPABASE_DB_PASSWORD: opcional,
  APP_TIMEZONE: z.string().default('America/Sao_Paulo'),
  APP_ACADEMIA_NOME: z.string().default('AngraFight'),
  APP_CORS_ORIGINS: z.string().default('http://localhost:5173'),
  APP_JWT_SECRET: z.string().default(''),
  APP_JWT_EXPIRATION_HOURS: z.coerce.number().int().positive().default(12),
  APP_ALUNO_SENHA_PADRAO: z.string().default('123456'),
  APP_ADMIN_NOME: z.string().default('Junior'),
  APP_ADMIN_EMAIL: z.string().default('junior@angrafight.com'),
  APP_ADMIN_PASSWORD: opcional,
  APP_RECONHECIMENTO_DISTANCIA_MAXIMA: z.coerce.number().positive().default(0.5),
  APP_KEEP_ALIVE_CRON: z.string().default('0 0 9 * * *'),
  APP_FINANCEIRO_CRON_GERAR_MENSALIDADES: z.string().default('0 0 6 1 * *'),
  APP_FINANCEIRO_DIA_VENCIMENTO: z.coerce.number().int().min(1).max(28).default(10),
  APP_FINANCEIRO_INICIO_COBRANCA: z.string().default('2026-12'),
  ASAAS_API_KEY: opcional,
  ASAAS_BASE_URL: z.string().default('https://api-sandbox.asaas.com/v3'),
  ASAAS_WEBHOOK_TOKEN: opcional,
  ASAAS_CRON_SINCRONIZAR: z.string().default('0 0 7 * * *'),
  /** Liga as tarefas agendadas (desligado nos testes). */
  APP_JOBS: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
})

export type Env = z.infer<typeof esquema>

/** Converte o endereço do banco (aceita o formato JDBC do Java) para postgresql://. */
export function urlDoBanco(e: Env): string {
  const bruta = e.DB_URL ?? e.SUPABASE_DB_URL
  if (!bruta) throw new Error('Defina DB_URL (ex.: postgresql://postgres@localhost:54329/angrafight_dev).')
  const url = new URL(bruta.replace(/^jdbc:/, ''))
  const usuario = e.DB_USER ?? e.SUPABASE_DB_USER
  const senha = e.DB_PASSWORD ?? e.SUPABASE_DB_PASSWORD
  if (usuario) url.username = encodeURIComponent(usuario)
  if (senha) url.password = encodeURIComponent(senha)
  url.searchParams.delete('channelBinding')
  return url.toString()
}

const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

/** Nos testes só é permitido banco local: protege contra escrever no banco real por engano. */
export function exigirBancoLocal(url: string): void {
  const host = new URL(url).hostname
  if (!HOSTS_LOCAIS.has(host)) {
    throw new Error(`Testes só rodam com banco local; DB_URL aponta para "${host}".`)
  }
}

export function lerEnv(fonte: NodeJS.ProcessEnv = process.env): Env {
  const r = esquema.safeParse(fonte)
  if (!r.success) {
    throw new Error('Configuração inválida: ' + r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
  }
  if (r.data.APP_JWT_SECRET.length < 32) {
    throw new Error('Defina APP_JWT_SECRET com pelo menos 32 caracteres (gere com: openssl rand -base64 48).')
  }
  if (r.data.NODE_ENV === 'test') exigirBancoLocal(urlDoBanco(r.data))
  return r.data
}

export function corsOrigins(e: Env): string[] {
  return e.APP_CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

export function nomeAcademia(e: Env): string {
  return e.APP_ACADEMIA_NOME.trim() || 'Academia'
}
