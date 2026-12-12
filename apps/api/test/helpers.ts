import { pino } from 'pino'
import { afterAll } from 'vitest'
import { criarApp } from '../src/app.js'
import { criarContexto, type Contexto } from '../src/contexto.js'
import { criarDb, type Db } from '../src/db.js'
import { lerEnv, urlDoBanco } from '../src/env.js'

const TABELAS = [
  'push_avisos_enviados',
  'push_inscricoes',
  'push_chaves',
  'aluno_acessos',
  'cobrancas',
  'graduacoes',
  'presencas',
  'mensalidades',
  'turma_horarios',
  'turmas',
  'alunos',
  'responsaveis',
  'plano_faixas',
  'planos',
  'regras_graduacao',
  'usuarios',
  'keep_alive',
]

/** Dados iniciais da V1 (planos padrão e regras de graduação) + ajuste da V12. */
const SEED = `
INSERT INTO planos (nome, tipo, valor, descricao) VALUES
  ('Mensal Adulto', 'MENSALIDADE', 150.00, 'Plano mensal padrão'),
  ('Bolsista', 'BOLSISTA', 0.00, 'Aluno isento de mensalidade');
INSERT INTO regras_graduacao (faixa, presencas_minimas, meses_minimos, meses_minimos_grau) VALUES
  ('BRANCA', 40, 4, 4), ('CINZA', 40, 4, 4), ('AMARELA', 40, 4, 4), ('LARANJA', 40, 4, 4),
  ('VERDE', 40, 4, 4), ('AZUL', 80, 8, 8), ('ROXA', 80, 8, 8), ('MARROM', 80, 8, 8),
  ('PRETA', 120, 12, 12);
`

export interface AmbienteTeste {
  ctx: Contexto
  db: Db
  app: ReturnType<typeof criarApp>
  /** Apaga tudo e recoloca os dados iniciais. */
  limpar: () => Promise<void>
}

export function ambienteDeTeste(extra: Record<string, string> = {}): AmbienteTeste {
  const env = lerEnv({ ...process.env, ...extra })
  const db = criarDb(urlDoBanco(env))
  const log = pino({ level: 'silent' })
  const ctx: Contexto = criarContexto(env, db, log)
  const app = criarApp(ctx)
  afterAll(async () => {
    await db.$disconnect()
  })
  return {
    ctx,
    db,
    app,
    limpar: async () => {
      await db.$executeRawUnsafe(`TRUNCATE ${TABELAS.join(', ')} RESTART IDENTITY CASCADE`)
      for (const sql of SEED.split(';').map((s) => s.trim()).filter(Boolean)) {
        await db.$executeRawUnsafe(sql)
      }
    },
  }
}

/** Cria um usuário da equipe e devolve o cabeçalho Authorization com um token válido. */
export async function loginEquipe(
  t: AmbienteTeste,
  perfil: 'ADMIN' | 'INSTRUTOR' = 'ADMIN',
  email = `${perfil.toLowerCase()}@teste.com`,
): Promise<string> {
  const u = await t.db.usuarios.create({
    data: { nome: `Usuário ${perfil}`, email, senha_hash: SENHA_123456, perfil },
  })
  return 'Bearer ' + t.ctx.tokens.gerarUsuario(u).valor
}

/** Token de aluno (escopo ALUNO). */
export function tokenAluno(t: AmbienteTeste, aluno: { id: bigint | number; nome: string }): string {
  return 'Bearer ' + t.ctx.tokens.gerarAluno(aluno).valor
}

/** bcrypt de "123456" (custo 4, só para testes rápidos). */
export const SENHA_123456 = '$2a$04$Fd9RtzSeo1G3EgzSeSegrOZ.ukl0m3DNiNuX3V3/Pv2MSMS2niCEq'
