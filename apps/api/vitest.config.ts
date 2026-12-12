import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@angrafight/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
    },
  },
  test: {
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: 'test',
      TZ: 'America/Sao_Paulo',
      DB_URL: process.env.TEST_DB_URL ?? 'postgresql://postgres@localhost:54329/angrafight_test',
      APP_JWT_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres!!',
      APP_CORS_ORIGINS: 'http://localhost:5173',
      APP_ADMIN_PASSWORD: '',
      APP_JOBS: 'false',
      ASAAS_API_KEY: '',
      ASAAS_WEBHOOK_TOKEN: 'token-webhook-teste',
    },
  },
})
