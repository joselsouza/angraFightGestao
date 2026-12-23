import 'dotenv/config'
import { defineConfig } from 'prisma/config'

function urlDoBanco(): string {
  const base = process.env.DB_URL ?? 'postgresql://postgres@localhost:54329/angrafight_dev'
  const i = base.indexOf('postgresql://')
  const url = new URL(i > 0 ? base.slice(i) : base)
  if (process.env.DB_USER) url.username = process.env.DB_USER
  if (process.env.DB_PASSWORD) url.password = process.env.DB_PASSWORD
  return url.toString()
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: urlDoBanco() },
})
