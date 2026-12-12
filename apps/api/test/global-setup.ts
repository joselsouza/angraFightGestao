import { readFileSync } from 'node:fs'
import pg from 'pg'
import { exigirBancoLocal } from '../src/env.js'

/** Recria o schema do banco de TESTE (sempre local) a partir da migration-base. */
export default async function setup(): Promise<void> {
  const url = process.env.TEST_DB_URL ?? 'postgresql://postgres@localhost:54329/angrafight_test'
  exigirBancoLocal(url)
  const sql = readFileSync(new URL('../prisma/migrations/0_init/migration.sql', import.meta.url), 'utf8')
  const cliente = new pg.Client({ connectionString: url })
  await cliente.connect()
  try {
    await cliente.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;')
    await cliente.query(sql)
  } finally {
    await cliente.end()
  }
}
