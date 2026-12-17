import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/lib/szabasterkep/**/*.test.ts',
      'src/lib/opti/engine/savos.test.ts',
      'src/lib/opti/engine/szelsoseges.test.ts',
      'src/lib/opti/engine/csikok.test.ts',
      'src/lib/opti/engine/vagasok.test.ts',
      'src/lib/opti/engine/szerkeszto.test.ts',
      'src/lib/opti/machine-profile.test.ts',
      'src/lib/opti/szabas-cimke.test.ts',
      'src/lib/quotes/szabas-terkep-design.test.ts'
    ],
    exclude: ['**/._*', '**/node_modules/**']
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  }
})
