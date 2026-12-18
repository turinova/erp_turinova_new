import { describe, expect, it } from 'vitest'

import { buildQuotePdfFilename } from './pdf-filename'

describe('buildQuotePdfFilename', () => {
  it('ajanlat_{vevo}_{szam}.pdf', () => {
    expect(
      buildQuotePdfFilename({
        customerName: 'Szabó Őrs & Társa Kft.',
        quoteNumber: 'Q-2026-798'
      })
    ).toBe('ajanlat_szabo_ors_tarsa_kft_q_2026_798.pdf')
  })
})
