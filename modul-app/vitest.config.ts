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
      'src/lib/opti/engine/terv-alairas.test.ts',
      'src/lib/opti/engine/munkalap.test.ts',
      'src/lib/opti/munkalap-el-igeny.test.ts',
      'src/lib/opti/munkalap-megmunkalas.test.ts',
      'src/lib/opti/munkalap-atvetel.test.ts',
      'src/lib/opti/opti-gabbiani.test.ts',
      'src/lib/opti/engine/darab-felirat.test.ts',
      'src/lib/jelenlet/expected-attendance-day.test.ts',
      'src/lib/opti/machine-profile.test.ts',
      'src/lib/opti/machine-folder-send.test.ts',
      'src/lib/opti/szabas-cimke.test.ts',
      'src/lib/opti/print-html.test.ts',
      'src/lib/opti/print-logo.test.ts',
      'src/lib/opti/rajz-cache.test.ts',
      'src/lib/quotes/szabas-fagyas-log.test.ts',
      'src/lib/opti/gepfajl-nev.test.ts',
      'src/lib/opti/cutting-plan-hash.test.ts',
      'src/lib/opti/cutting-plan-validate.test.ts',
      'src/lib/quotes/cutting-plan-save.test.ts',
      'src/lib/quotes/cutting-plan-ui-stale.test.ts',
      'src/lib/quotes/opti-panel-persist.test.ts',
      'src/lib/quotes/munkalap-mennyiseg.test.ts',
      'src/lib/quotes/gyartasba-adas-pipeline-core.test.ts',
      'src/lib/quotes/cutting-plan-elavult.test.ts',
      'src/lib/quotes/gyartasba-adas-perf.test.ts',
      'src/lib/quotes/cutting-plan-embed.test.ts',
      'src/lib/quotes/quote-barcode.test.ts',
      'src/lib/opti/gepfajl-kiadas.test.ts',
      'src/lib/safe-filename.test.ts',
      'src/lib/quotes/pdf-filename.test.ts',
      'src/lib/quotes/szabas-terkep-design.test.ts',
      'src/lib/quotes/szabas-default-machine.test.ts',
      'src/lib/quotes/szabas-terkep-primary.test.ts',
      'src/lib/quotes/szabas-terkep-load.test.ts',
      'src/lib/quotes/assign-production-machine.test.ts'
    ],
    exclude: ['**/._*', '**/node_modules/**']
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  }
})
