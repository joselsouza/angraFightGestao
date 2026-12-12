import { createHash } from 'node:crypto'
import jwt from 'jsonwebtoken'

/**
 * JWT HS256 compatível com o TokenService/SecurityConfig do Java:
 *  - chave = SHA-256(APP_JWT_SECRET);
 *  - claims: iss "angrafight-gestao", sub, scope, nome e uid (equipe) ou aid (aluno);
 *  - validade de APP_JWT_EXPIRATION_HOURS horas; 60s de tolerância no relógio (padrão do Spring).
 * Um token emitido pelo Java vale no Node e vice-versa.
 */
export const EMISSOR = 'angrafight-gestao'

export interface Claims {
  sub: string
  scope: string
  nome?: string
  uid?: number
  aid?: number
  iat?: number
  exp?: number
  iss?: string
}

export interface Token {
  valor: string
  expiraEm: Date
}

export function chaveJwt(segredo: string): Buffer {
  return createHash('sha256').update(segredo, 'utf8').digest()
}

export class ServicoDeTokens {
  private readonly chave: Buffer

  constructor(
    segredo: string,
    private readonly horas: number,
  ) {
    this.chave = chaveJwt(segredo)
  }

  private assinar(claims: Omit<Claims, 'iat' | 'exp' | 'iss'>, agora: Date): Token {
    const iat = Math.floor(agora.getTime() / 1000)
    const expiraEm = new Date(agora.getTime() + this.horas * 3_600_000)
    const exp = Math.floor(expiraEm.getTime() / 1000)
    const valor = jwt.sign({ ...claims, iss: EMISSOR, iat, exp }, this.chave, { algorithm: 'HS256' })
    return { valor, expiraEm }
  }

  gerarUsuario(u: { id: bigint | number; email: string; nome: string; perfil: string }, agora = new Date()): Token {
    return this.assinar({ sub: u.email, uid: Number(u.id), nome: u.nome, scope: u.perfil }, agora)
  }

  gerarAluno(a: { id: bigint | number; nome: string }, agora = new Date()): Token {
    return this.assinar({ sub: `aluno:${Number(a.id)}`, aid: Number(a.id), nome: a.nome, scope: 'ALUNO' }, agora)
  }

  /** Lança erro se a assinatura não confere ou o token expirou. */
  verificar(valor: string): Claims {
    const c = jwt.verify(valor, this.chave, { algorithms: ['HS256'], clockTolerance: 60 })
    if (typeof c === 'string' || typeof c.sub !== 'string') throw new Error('token sem subject')
    return c as Claims
  }
}
