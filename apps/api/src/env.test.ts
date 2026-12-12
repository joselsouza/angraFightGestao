import { describe, expect, it } from 'vitest'
import { exigirBancoLocal, lerEnv, urlDoBanco } from './env.js'

const base = { APP_JWT_SECRET: 'x'.repeat(32), DB_URL: 'postgresql://u@localhost:54329/db' }

describe('env', () => {
  it('aceita DB_URL em formato JDBC (como no Java) e injeta usuário e senha', () => {
    const env = lerEnv({
      ...base,
      NODE_ENV: 'development',
      DB_URL: 'jdbc:postgresql://host.neon.tech/banco?sslmode=require&channelBinding=require',
      DB_USER: 'joao',
      DB_PASSWORD: 's3nh@',
    })
    expect(urlDoBanco(env)).toBe('postgresql://joao:s3nh%40@host.neon.tech/banco?sslmode=require')
  })

  it('recusa segredo JWT com menos de 32 caracteres', () => {
    expect(() => lerEnv({ ...base, APP_JWT_SECRET: 'curto' })).toThrow(/32 caracteres/)
  })

  it('nos testes, recusa banco que não seja local', () => {
    expect(() => exigirBancoLocal('postgresql://u:p@ep-xyz.neon.tech/db')).toThrow(/banco local/)
    expect(() =>
      lerEnv({ ...base, NODE_ENV: 'test', DB_URL: 'postgresql://u:p@ep-xyz.neon.tech/db' }),
    ).toThrow(/banco local/)
    expect(() => exigirBancoLocal('postgresql://u@127.0.0.1:5432/db')).not.toThrow()
  })
})
