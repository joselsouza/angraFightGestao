import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const shared = fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url))
const academia = fileURLToPath(new URL('./test/academia-teste.ts', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@angrafight/shared': shared, 'virtual:academia': academia } },
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'] },
})
