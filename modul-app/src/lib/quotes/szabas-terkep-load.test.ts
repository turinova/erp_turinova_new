import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import sharp from 'sharp'

import {
  loadMunkalapTurinovaLogoDataUrl,
  resetMunkalapPrintLogoCacheForTest
} from '@/lib/opti/munkalap-print-logo-server'
import { MUNKALAP_LABLEC_LOGO_PX } from '@/lib/opti/print-logo'

const root = join(process.cwd(), 'src')

function src(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

describe('szabástérkép első betöltés', () => {
  it('a lean anyagselect nem kér image_url-t', () => {
    const queries = src('lib/opti/queries.ts')
    const start = queries.indexOf('const SHEET_LEAN_SELECT')
    const lean = queries.slice(start, queries.indexOf('`', start + 30) + 1)
    expect(lean).toContain('grain_direction')
    expect(lean).not.toContain('image_url')
  })

  it('a staff oldal nem tölti a nyomtatási logót és a teljes katalógust', () => {
    const page = src('app/(app)/ajanlatok/[id]/szabas-terkep/page.tsx')
    expect(page).toContain('loadSzabasTerkepPageData')
    expect(page).not.toContain('loadPdfLogos')
    expect(page).not.toContain('listOptiSheetMaterials(')
  })

  it('a partner oldal sem kéri a nyomtatási csomagot', () => {
    const page = src(
      'app/(partner)/partner/(app)/ajanlatok/[id]/szabas-terkep/page.tsx'
    )
    expect(page).toContain('partnerMode: true')
    expect(page).not.toContain('loadPdfLogos')
    expect(page).not.toContain('loadQuoteElolegOsszesen')
  })

  it('partner adatlapon nincs Szabás térkép gomb', () => {
    const detail = src('components/quotes/quote-detail-client.tsx')
    expect(detail).toContain('isPartner ? null')
    expect(detail).not.toContain('partnerHref(\n                                  `/ajanlatok/${quote.id}/szabas-terkep`')
  })

  it('megnyitáskor a kliens a szerver tervéből rajzol', () => {
    const client = src('components/quotes/szabas-terkep-client.tsx')
    expect(client).toContain('initialBoot')
    expect(client).toContain('fetchSzabasElolegFrissen')
    expect(client).toContain('ensurePrintPack')
  })
})

describe('munkalap logó szerver', () => {
  it('a Turinova logót a lábléc méretére kicsinyíti és cache-eli', async () => {
    resetMunkalapPrintLogoCacheForTest()
    const first = await loadMunkalapTurinovaLogoDataUrl()
    const second = await loadMunkalapTurinovaLogoDataUrl()
    expect(first).toMatch(/^data:image\/png;base64,/)
    expect(second).toBe(first)
    const raw = Buffer.from(first!.split(',')[1]!, 'base64')
    const meta = await sharp(raw).metadata()
    expect(meta.width ?? 0).toBeLessThanOrEqual(MUNKALAP_LABLEC_LOGO_PX)
    const original = readFileSync(
      join(process.cwd(), 'public', 'images', 'turinova-logo.png')
    )
    expect(raw.byteLength).toBeLessThan(original.byteLength)
  })
})
