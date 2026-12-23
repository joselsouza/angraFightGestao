import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import academia from './academia.plugin'

const shared = fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url))

export default defineConfig({
  plugins: [react(), academia()],
  resolve: { alias: { '@angrafight/shared': shared } },
})
