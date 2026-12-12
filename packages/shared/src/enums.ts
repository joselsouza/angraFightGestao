/** Enums do domínio, iguais aos do back-end Java e às CHECK constraints do banco. */

export const PERFIS = ['ADMIN', 'INSTRUTOR'] as const
export type Perfil = (typeof PERFIS)[number]

/** Escopos do JWT (claim "scope"). */
export const SCOPES = ['ADMIN', 'INSTRUTOR', 'ALUNO'] as const
export type Scope = (typeof SCOPES)[number]
