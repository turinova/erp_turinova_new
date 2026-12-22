/**
 * Munkalap logó: szerveroldali kicsinyítés + tömörítés.
 * A nyomtatóablak továbbra is data URL-t kap.
 */

import { readFile } from 'fs/promises'
import { join } from 'path'

import sharp from 'sharp'

import {
  MUNKALAP_FEJLEC_LOGO_PX,
  MUNKALAP_LABLEC_LOGO_PX
} from '@/lib/opti/print-logo'

const LOGO_TTL_MS = 10 * 60 * 1000

type CacheEntry = { at: number; dataUrl: string }

const cache = new Map<string, CacheEntry>()

function cacheFresh(at: number): boolean {
  return Date.now() - at < LOGO_TTL_MS
}

function cacheKey(
  tenantId: string,
  logoUrl: string,
  maxWidthPx: number
): string {
  return `${tenantId}\n${logoUrl}\n${maxWidthPx}`
}

async function shrinkToPngDataUrl(
  input: Buffer,
  maxWidthPx: number
): Promise<string> {
  const out = await sharp(input)
    .rotate()
    .resize({
      width: maxWidthPx,
      withoutEnlargement: true
    })
    .png({ compressionLevel: 9 })
    .toBuffer()
  return `data:image/png;base64,${out.toString('base64')}`
}

async function loadBytes(logoUrl: string): Promise<Buffer | null> {
  try {
    const res = await fetch(logoUrl)
    if (!res.ok) return null
    return Buffer.from(await res.arrayBuffer())
  } catch {
    console.warn('Could not load tenant company logo')
    return null
  }
}

/** Céglogó a munkalap fejlécéhez, tenant + logo_url kulccsal cache-elve. */
export async function loadMunkalapCegLogoDataUrl(
  tenantId: string,
  logoUrl: string | null | undefined
): Promise<string | null> {
  const url = logoUrl?.trim() || ''
  if (!url) return null
  const key = cacheKey(tenantId, url, MUNKALAP_FEJLEC_LOGO_PX)
  const hit = cache.get(key)
  if (hit && cacheFresh(hit.at)) return hit.dataUrl
  const buf = await loadBytes(url)
  if (!buf) return null
  try {
    const dataUrl = await shrinkToPngDataUrl(buf, MUNKALAP_FEJLEC_LOGO_PX)
    cache.set(key, { at: Date.now(), dataUrl })
    return dataUrl
  } catch (err) {
    console.warn('Could not shrink tenant company logo', err)
    return null
  }
}

/** Turinova logó a munkalap láblécéhez. */
export async function loadMunkalapTurinovaLogoDataUrl(): Promise<string | null> {
  const key = cacheKey('turinova', 'public/images/turinova-logo.png', MUNKALAP_LABLEC_LOGO_PX)
  const hit = cache.get(key)
  if (hit && cacheFresh(hit.at)) return hit.dataUrl
  try {
    const buf = await readFile(
      join(process.cwd(), 'public', 'images', 'turinova-logo.png')
    )
    const dataUrl = await shrinkToPngDataUrl(buf, MUNKALAP_LABLEC_LOGO_PX)
    cache.set(key, { at: Date.now(), dataUrl })
    return dataUrl
  } catch (err) {
    console.warn('Could not load Turinova logo file', err)
    return null
  }
}

export function resetMunkalapPrintLogoCacheForTest(): void {
  cache.clear()
}
