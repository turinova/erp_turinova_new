/** Ékezet- és írásjel-független kulcs a leírás-egyezéshez. */
export function normalizeText(raw: string | null | undefined): string {
  return (raw ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[''`´]/g, '')
    .replace(/&quot;|&amp;|&lt;|&gt;/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function normalizeUomToken(
  uom: string | null | undefined,
  own: string | null | undefined
): string {
  const o = (own ?? '').trim()
  const u = (uom ?? '').trim()
  const raw = o && o.toUpperCase() !== 'OWN' ? o : u
  return raw.replace(/\s+/g, '').toUpperCase()
}

export function dimsKey(
  lengthMm: number | null,
  widthMm: number | null,
  thicknessMm: number | null
): string | null {
  if (lengthMm == null || widthMm == null) return null
  const L = Math.max(lengthMm, widthMm)
  const W = Math.min(lengthMm, widthMm)
  const t =
    thicknessMm != null && Number.isFinite(thicknessMm)
      ? String(thicknessMm).replace(/\.0$/, '')
      : '?'
  return `${L}x${W}x${t}`
}
