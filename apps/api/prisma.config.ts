import 'dotenv/config'
import { defineConfig } from 'prisma/config'

/** Mesmo DB_URL da API (postgresql://). DB_USER/DB_PASSWORD, se definidos, entram na URL. */
function urlDoBanco(): string {
  const base = process.env.DB_URL ?? 'postgresql://postgres@localhost:54329/angrafight_dev'
  const url = new URL(base.replace(/^jdbc:/, ''))
  if (process.env.DB_USER) url.username = process.env.DB_USER
  if (process.env.DB_PASSWORD) url.password = process.env.DB_PASSWORD
  return url.toString()
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: urlDoBanco() },
})
