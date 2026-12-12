import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chaveJwt, ServicoDeTokens } from './token.js'

const SEGREDO_JAVA = 'segredo-de-paridade-com-mais-de-32-caracteres'
/** Token emitido pelo back-end Java (POST /api/auth/login) com o segredo acima. */
const TOKEN_DO_JAVA =
  'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZG1pbkB0ZXN0ZS5jb20iLCJ1aWQiOjEsInNjb3BlIjoiQURNSU4iLCJpc3MiOiJhbmdyYWZpZ2h0LWdlc3RhbyIsIm5vbWUiOiJBZG1pbiBUZXN0ZSIsImV4cCI6MTc5NzEyODUxOCwiaWF0IjoxNzk3MDg1MzE4fQ.bbg70vvB_516g9ZJ0Nkb-2wrnTiGUB-YcPrJ6HKGlPU'

afterEach(() => vi.useRealTimers())

describe('JWT compatível com o Java', () => {
  it('aceita um token emitido pelo Spring (chave = SHA-256 do segredo)', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'))
    const c = new ServicoDeTokens(SEGREDO_JAVA, 12).verificar(TOKEN_DO_JAVA)
    expect(c).toMatchObject({ sub: 'admin@teste.com', uid: 1, scope: 'ADMIN', nome: 'Admin Teste', iss: 'angrafight-gestao' })
  })

  it('recusa o token do Java depois de expirado (com 60s de tolerância)', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const exp = JSON.parse(Buffer.from(TOKEN_DO_JAVA.split('.')[1]!, 'base64url').toString()).exp as number
    vi.setSystemTime(new Date((exp + 30) * 1000))
    expect(() => new ServicoDeTokens(SEGREDO_JAVA, 12).verificar(TOKEN_DO_JAVA)).not.toThrow()
    vi.setSystemTime(new Date((exp + 61) * 1000))
    expect(() => new ServicoDeTokens(SEGREDO_JAVA, 12).verificar(TOKEN_DO_JAVA)).toThrow(/expired/)
  })

  it('recusa token assinado com outro segredo', () => {
    expect(() => new ServicoDeTokens('outro-segredo-com-mais-de-32-caracteres!!', 12).verificar(TOKEN_DO_JAVA)).toThrow()
  })

  it('gera token HS256 com os mesmos claims do TokenService', () => {
    const s = new ServicoDeTokens(SEGREDO_JAVA, 12)
    const agora = new Date('2026-12-12T15:00:00Z')
    const t = s.gerarAluno({ id: 7n, nome: 'Maria' }, agora)
    const [h, p, assinatura] = t.valor.split('.')
    const esperada = createHmac('sha256', chaveJwt(SEGREDO_JAVA)).update(`${h}.${p}`).digest('base64url')
    expect(assinatura).toBe(esperada)
    expect(JSON.parse(Buffer.from(h!, 'base64url').toString()).alg).toBe('HS256')
    expect(JSON.parse(Buffer.from(p!, 'base64url').toString())).toEqual({
      sub: 'aluno:7',
      aid: 7,
      nome: 'Maria',
      scope: 'ALUNO',
      iss: 'angrafight-gestao',
      iat: 1797087600,
      exp: 1797087600 + 12 * 3600,
    })
    expect(t.expiraEm.toISOString()).toBe('2026-12-13T03:00:00.000Z')
  })
})
