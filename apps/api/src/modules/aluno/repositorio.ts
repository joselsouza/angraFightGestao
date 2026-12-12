import type { Db } from '../../db.js'
import { Prisma } from '../../generated/prisma/client.js'

/**
 * Acesso às colunas pesadas do aluno (foto e vetor facial), como a entidade AlunoMidia do Java.
 * O vetor facial é lido/gravado por SQL: o Prisma trata FLOAT8[] nulo como lista vazia, e aqui
 * NULL (sem rosto) e um vetor gravado precisam continuar diferentes.
 */
type Tx = Pick<Db, '$queryRaw' | '$executeRaw'>

export interface Midia {
  foto: string | null
  temRosto: boolean
}

export async function lerMidia(db: Tx, id: bigint): Promise<Midia | null> {
  const linhas = await db.$queryRaw<{ foto: string | null; tem_rosto: boolean }[]>`
    SELECT foto, face_descriptor IS NOT NULL AS tem_rosto FROM alunos WHERE id = ${id}`
  const l = linhas[0]
  return l ? { foto: l.foto, temRosto: l.tem_rosto } : null
}

export async function idsComRosto(db: Tx): Promise<Set<string>> {
  const linhas = await db.$queryRaw<{ id: bigint }[]>`SELECT id FROM alunos WHERE face_descriptor IS NOT NULL`
  return new Set(linhas.map((l) => String(l.id)))
}

export async function gravarDescritor(db: Tx, id: bigint, vetor: number[] | null): Promise<void> {
  if (vetor === null) {
    await db.$executeRaw`UPDATE alunos SET face_descriptor = NULL WHERE id = ${id}`
  } else {
    await db.$executeRaw`UPDATE alunos SET face_descriptor = ${vetor}::float8[] WHERE id = ${id}`
  }
}

/** Vetores faciais dos alunos ativos que deram consentimento (para o reconhecimento). */
export async function descritoresReconheciveis(db: Tx): Promise<{ id: bigint; vetor: number[] }[]> {
  const linhas = await db.$queryRaw<{ id: bigint; face_descriptor: number[] }[]>(Prisma.sql`
    SELECT id, face_descriptor FROM alunos
    WHERE face_descriptor IS NOT NULL AND ativo = true AND consentimento_biometria = true
    ORDER BY id`)
  return linhas.map((l) => ({ id: l.id, vetor: l.face_descriptor.map(Number) }))
}
