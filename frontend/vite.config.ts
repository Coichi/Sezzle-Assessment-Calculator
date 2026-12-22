import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The frontend runs on 4681 and proxies /api to the Go backend on 4680, so
// the browser sees a single origin and no CORS setup is needed. strictPort
// makes Vite fail loudly instead of silently picking another port.
const FRONTEND_PORT = 4681
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:4680'
const proxy = { '/api': { target: apiTarget, changeOrigin: true } }

export default defineConfig({
  plugins: [react()],
  server: { port: FRONTEND_PORT, strictPort: true, proxy },
  preview: { port: FRONTEND_PORT, strictPort: true, proxy },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/main.tsx', 'src/**/*.d.ts', 'src/**/*.test.{ts,tsx}', 'src/test/**'],
      reporter: ['text', 'html', 'lcov', 'json-summary'],
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90 },
    },
  },
})
