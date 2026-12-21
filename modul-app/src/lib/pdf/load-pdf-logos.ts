import { readFile } from 'fs/promises'
import { join } from 'path'

export type PdfLogos = {
  tenantCompanyLogoBase64: string
  turinovaLogoBase64: string
}

const LOGO_TTL_MS = 10 * 60 * 1000

let turinovaLogoCache: { at: number; b64: string } | null = null
const tenantLogoCache = new Map<string, { at: number; b64: string }>()

function cacheFresh(at: number): boolean {
  return Date.now() - at < LOGO_TTL_MS
}

async function loadTurinovaLogo(): Promise<string> {
  if (turinovaLogoCache && cacheFresh(turinovaLogoCache.at)) {
    return turinovaLogoCache.b64
  }
  try {
    const buf = await readFile(
      join(process.cwd(), 'public', 'images', 'turinova-logo.png')
    )
    const b64 = buf.toString('base64')
    turinovaLogoCache = { at: Date.now(), b64 }
    return b64
  } catch {
    console.warn('Could not load Turinova logo file')
    return ''
  }
}

async function loadTenantLogo(logoUrl: string): Promise<string> {
  const hit = tenantLogoCache.get(logoUrl)
  if (hit && cacheFresh(hit.at)) return hit.b64
  try {
    const res = await fetch(logoUrl)
    if (!res.ok) return ''
    const buf = Buffer.from(await res.arrayBuffer())
    const b64 = buf.toString('base64')
    tenantLogoCache.set(logoUrl, { at: Date.now(), b64 })
    return b64
  } catch {
    console.warn('Could not load tenant company logo')
    return ''
  }
}

/** Load tenant + Turinova logos as base64 for PDF embedding (same as lapszabászat route). */
export async function loadPdfLogos(
  logoUrl: string | null | undefined
): Promise<PdfLogos> {
  const [tenantCompanyLogoBase64, turinovaLogoBase64] = await Promise.all([
    logoUrl ? loadTenantLogo(logoUrl) : Promise.resolve(''),
    loadTurinovaLogo()
  ])

  return { tenantCompanyLogoBase64, turinovaLogoBase64 }
}

/** Teszt: cache ürítés. */
export function resetPdfLogoCacheForTest(): void {
  turinovaLogoCache = null
  tenantLogoCache.clear()
}
