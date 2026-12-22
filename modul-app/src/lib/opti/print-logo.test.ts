import { describe, expect, it } from 'vitest'

import { adatUrlBolBlobSrc } from '@/lib/opti/print-logo'

describe('adatUrlBolBlobSrc', () => {
  it('createObjectURL nélkül változatlan HTML; különben blob cím', () => {
    const html = '<img src="data:image/png;base64,AAAA">'
    const out = adatUrlBolBlobSrc(html)
    if (typeof URL.createObjectURL !== 'function') {
      expect(out.html).toBe(html)
    } else {
      expect(out.html).toMatch(/^<img src="blob:/)
      expect(out.html).not.toContain('data:image/png')
    }
    out.revoke()
  })

  it('ugyanaz a data URL kétszer egy blob címre megy', () => {
    if (typeof URL.createObjectURL !== 'function') return
    const html =
      '<img src="data:image/png;base64,AAAA"><img src="data:image/png;base64,AAAA">'
    const out = adatUrlBolBlobSrc(html)
    const blobs = [...out.html.matchAll(/blob:[^"]+/g)].map((m) => m[0])
    expect(blobs).toHaveLength(2)
    expect(blobs[0]).toBe(blobs[1])
    out.revoke()
  })
})
