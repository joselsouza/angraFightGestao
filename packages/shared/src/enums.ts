/** Enums do domínio, iguais aos do back-end Java e às CHECK constraints do banco. */

export const PERFIS = ['ADMIN', 'INSTRUTOR'] as const
export type Perfil = (typeof PERFIS)[number]

/** Escopos do JWT (claim "scope"). */
export const SCOPES = ['ADMIN', 'INSTRUTOR', 'ALUNO'] as const
export type Scope = (typeof SCOPES)[number]

/** Faixas na ordem de graduação (a ordem importa: é a do enum Java). */
export const FAIXAS = ['BRANCA', 'CINZA', 'AMARELA', 'LARANJA', 'VERDE', 'AZUL', 'ROXA', 'MARROM', 'PRETA'] as const
export type Faixa = (typeof FAIXAS)[number]

export const GRAUS_MAXIMOS = 4
export const GRAUS_MAXIMOS_PRETA = 6

export function grausMaximos(f: Faixa): number {
  return f === 'PRETA' ? GRAUS_MAXIMOS_PRETA : GRAUS_MAXIMOS
}

export function proximaFaixa(f: Faixa): Faixa {
  return f === 'PRETA' ? 'PRETA' : FAIXAS[FAIXAS.indexOf(f) + 1]!
}

export function ordemFaixa(f: Faixa): number {
  return FAIXAS.indexOf(f)
}

export const SEXOS = ['MASCULINO', 'FEMININO'] as const
export type Sexo = (typeof SEXOS)[number]

export const TIPOS_PLANO = ['MENSALIDADE', 'BOLSISTA'] as const
export type TipoPlano = (typeof TIPOS_PLANO)[number]

export const ORIGENS_PRESENCA = ['MANUAL', 'RECONHECIMENTO_FACIAL'] as const
export type OrigemPresenca = (typeof ORIGENS_PRESENCA)[number]

export const STATUS_MENSALIDADE = ['PENDENTE', 'PAGO', 'CANCELADO'] as const
export type StatusMensalidade = (typeof STATUS_MENSALIDADE)[number]

export const FORMAS_PAGAMENTO = ['PIX', 'DINHEIRO', 'CARTAO', 'TRANSFERENCIA', 'BOLETO'] as const
export type FormaPagamento = (typeof FORMAS_PAGAMENTO)[number]

export const TIPOS_COBRANCA = ['UNICA', 'RECORRENTE'] as const
export type TipoCobranca = (typeof TIPOS_COBRANCA)[number]

export const FORMAS_COBRANCA = ['INDEFINIDA', 'PIX', 'CARTAO', 'BOLETO'] as const
export type FormaCobranca = (typeof FORMAS_COBRANCA)[number]

export const CICLOS_COBRANCA = ['MENSAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL'] as const
export type CicloCobranca = (typeof CICLOS_COBRANCA)[number]

export const STATUS_COBRANCA = ['PENDENTE', 'VENCIDA', 'PAGA', 'ESTORNADA', 'ENCERRADA'] as const
export type StatusCobranca = (typeof STATUS_COBRANCA)[number]

/** Dia da semana ISO 8601: 1 = segunda ... 7 = domingo. */
export const DIAS_SEMANA = [1, 2, 3, 4, 5, 6, 7] as const
