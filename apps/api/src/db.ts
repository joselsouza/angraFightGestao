import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client.js'

export type Db = InstanceType<typeof PrismaClient>

/** Pool pequeno, igual ao Hikari do Java (maximum-pool-size: 5). */
export function criarDb(url: string): Db {
  const adapter = new PrismaPg({ connectionString: url, max: 5 })
  return new PrismaClient({ adapter })
}
