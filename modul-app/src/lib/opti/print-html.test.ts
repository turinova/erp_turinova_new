import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  resolvePrintTitle,
  stripPrintTitleSuffix
} from '@/lib/opti/print-html'

describe('resolvePrintTitle', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('fileTitle megvan → azt használja', () => {
    expect(
      resolvePrintTitle({
        fileTitle: 'munkalap_hirosablakkft_1203_449',
        rendeles: '449'
      })
    ).toBe('munkalap_hirosablakkft_1203_449')
  })

  it('üres fileTitle → munkalap_{rendeles} + console.error', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(resolvePrintTitle({ fileTitle: '  ', rendeles: '449' })).toBe(
      'munkalap_449'
    )
    expect(err).toHaveBeenCalled()
    expect(resolvePrintTitle({ rendeles: '449' })).toBe('munkalap_449')
    err.mockRestore()
  })

  it('se fileTitle, se rendeles → munkalap_0', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(resolvePrintTitle({})).toBe('munkalap_0')
    err.mockRestore()
  })
})

describe('stripPrintTitleSuffix', () => {
  it('levágja a Cursor / Turinova toldalékot', () => {
    expect(
      stripPrintTitleSuffix('munkalap_hirosablakkft_1203_449 — erp_turinova_new')
    ).toBe('munkalap_hirosablakkft_1203_449')
    expect(
      stripPrintTitleSuffix('munkalap_hirosablakkft_1203_449 · Turinova')
    ).toBe('munkalap_hirosablakkft_1203_449')
  })
})
