import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './testes',
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [['list']],
  outputDir: '../.local/e2e-resultados',
  use: {
    baseURL: 'http://localhost:4173',
    timezoneId: 'America/Sao_Paulo',
    locale: 'pt-BR',
    trace: 'off',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: [
    {
      command: 'sh e2e/subir-api.sh',
      cwd: '..',
      url: 'http://localhost:8181/api/health',
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'npm run build -w @angrafight/web && npm run preview -w @angrafight/web -- --port 4173 --strictPort',
      cwd: '..',
      url: 'http://localhost:4173',
      env: { VITE_API_URL: 'http://localhost:8181' },
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
})
