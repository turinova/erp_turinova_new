import { describe, expect, it } from 'vitest'

import { safeFilename, safeFilenameAlnum } from './safe-filename'

describe('safeFilename', () => {
  it('Szabó Őrs & Társa Kft. → szabo_ors_tarsa_kft', () => {
    expect(safeFilename('Szabó Őrs & Társa Kft.')).toBe('szabo_ors_tarsa_kft')
  })

  it('ékezet, szóköz, kötőjel', () => {
    expect(safeFilename('Ladányi Sanyi')).toBe('ladanyi_sanyi')
    expect(safeFilename('Q-2026-798')).toBe('q_2026_798')
    expect(safeFilename('351-FS08-18')).toBe('351_fs08_18')
  })

  it('több elválasztó egybe; szélek', () => {
    expect(safeFilename('  A---B__C  ')).toBe('a_b_c')
    expect(safeFilename('___')).toBe('dokumentum')
    expect(safeFilename('')).toBe('dokumentum')
  })

  it('opcionális maxLen', () => {
    expect(safeFilename('szabo_ors_tarsa_kft', 5)).toBe('szabo')
    expect(safeFilename('abc_def', 4)).toBe('abc')
  })
})

describe('safeFilenameAlnum', () => {
  it('vevő aláhúzás nélkül', () => {
    expect(safeFilenameAlnum('Mező Dávid')).toBe('mezodavid')
    expect(safeFilenameAlnum('Ladányi Sanyi')).toBe('ladanyisanyi')
    expect(safeFilenameAlnum('Szabó Őrs & Társa Kft.')).toBe('szaboorstarsakft')
  })
})
