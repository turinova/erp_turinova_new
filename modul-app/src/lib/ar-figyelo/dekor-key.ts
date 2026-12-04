/**
 * Dekorkulcs párosítás — port a nav-exports/_work/build_ar_osszevetes_2026.py
 * + Fa-Feri / Forest / ER-FA számlaszöveg minták.
 */

/** Alfanumerikus UPPER kulcs (H3303ST10, 121FS01). */
export function dekorKey(raw: string | null | undefined): string {
  return (raw ?? '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^0-9A-Z]/g, '')
}

/** ST10 / FS01 / PS stb. utótag levágása → alapdekor. */
export function dekorBase(k: string): string {
  const m = k.match(
    /^([A-Z]*\d+[A-Z]{0,2}?)(ST\d+|FS\d+|PS\d+|SM|BS|PE|PW)?$/
  )
  return m?.[1] ?? k
}

/** Beszállítói belső cikkszám — nem dekor (ER-FA KASN/FEGÖ…). */
export function isSupplierSkuNoise(raw: string): boolean {
  const k = dekorKey(raw)
  if (!k) return true
  if (/^(KASN|FEGO|FEGOE|FEGE|KAS)\d/.test(k)) return true
  if (k.length > 18) return true
  // túl hosszú vegyes belső kód
  if (/^\d{6,}$/.test(k)) return true
  return false
}

const BRAND_NOISE_RE =
  /\b(butorlap|bútorlap|munkalap|hatfal|hátfal|laminált|laminált|laminalt|egger|falco|kaindl|kronospan|neotop|evogloss|uni|akcios|akciós)\b/gi

/** Machine_code / névből dekor (vastagság suffix levágva, mint offline). */
export function dekorFromMaterialCode(
  machineCodeOrName: string | null | undefined,
  thicknessMm?: number | null
): string {
  const raw = (machineCodeOrName ?? '').trim()
  if (!raw) return ''
  let dec = raw
  if (thicknessMm != null && Number.isFinite(thicknessMm)) {
    const th = String(thicknessMm)
      .replace(/\.0+$/, '')
      .replace(/(\.\d*?)0+$/, '$1')
    const re = new RegExp(
      `[\\-\\s]+${th.replace('.', '\\.')}(\\.\\d+)?$`,
      'i'
    )
    const stripped = dec.replace(re, '')
    if (stripped && stripped !== dec) dec = stripped
  }
  if (dekorKey(dec) === dekorKey(raw) || !dec) {
    const parts = raw.split(/\s+\d{1,2}(?:[.,]\d+)?\s/)
    if (parts[0]?.trim()) dec = parts[0].trim()
  }
  return dekorKey(dec)
}

/** Linear név: „H1277-22-1-…” → H1277 (width token előtt). */
export function dekorFromLinearName(
  name: string | null | undefined,
  widthMm?: number | null
): string {
  const raw = (name ?? '').trim()
  if (!raw) return ''
  const toks = raw.split('-')
  if (widthMm != null) {
    const w = String(Math.round(widthMm))
    const idx = toks.findIndex((t) => t === w)
    if (idx > 0) return dekorKey(toks.slice(0, idx).join('-'))
  }
  return dekorKey(toks[0] ?? raw)
}

/**
 * Számla szöveg + cikkszámokból dekorkód jelöltek.
 * Fa-Feri: 121 FS01 · Forest: EGGER H3702 ST10 · ER-FA: U961 st7
 */
export function extractDekorCandidates(input: {
  description?: string | null
  productCodes?: string[]
}): string[] {
  const out: string[] = []
  const seen = new Set<string>()

  function push(raw: string) {
    if (isSupplierSkuNoise(raw)) return
    const k = dekorKey(raw)
    if (k.length < 3) return
    if (/^\d{1,4}$/.test(k)) return
    if (seen.has(k)) return
    seen.add(k)
    out.push(k)
    const b = dekorBase(k)
    if (
      b &&
      b !== k &&
      !seen.has(b) &&
      b.length >= 3 &&
      !/^\d{1,4}$/.test(b)
    ) {
      seen.add(b)
      out.push(b)
    }
  }

  for (const c of input.productCodes ?? []) {
    if (!c?.trim()) continue
    if (isSupplierSkuNoise(c)) continue
    // csak ha dekor-szerű (betű+szám / ismert utótag)
    const k = dekorKey(c)
    if (
      /^(?:[A-Z]{1,3}\d{2,5}|[A-Z]*\d{2,4}(?:FS|PS|ST|SM|BS)\d*)/.test(k) ||
      /(?:ST|FS|PS|SM|BS)\d*$/.test(k)
    ) {
      push(c.trim())
    }
  }

  let desc = input.description ?? ''
  // Forest előtagok: BÚTORLAP EGGER UNI …
  desc = desc.replace(BRAND_NOISE_RE, ' ')

  // Fa-Feri: 121 FS01 / 116 SM / 350FS15
  const falco = desc.matchAll(
    /\b(\d{2,4})\s*[-_/]?\s*(FS\d+|PS\d+|ST\d+|SM|BS|PE|PW)\b/gi
  )
  for (const m of falco) {
    push(`${m[1]}${m[2]}`)
  }
  const falcoGlued = desc.matchAll(
    /\b(\d{2,4})(FS\d+|PS\d+|ST\d+|SM|BS)\b/gi
  )
  for (const m of falcoGlued) {
    push(`${m[1]}${m[2]}`)
  }

  // Egger / általános: H3702 ST10, U705ST9, W1000, A817 ps11
  const eggerSpaced = desc.matchAll(
    /\b([A-Z]{1,3}\d{2,5})\s*[-_/]?\s*((?:ST|FS|PS|TM)\d+[A-Z0-9\/]*)\b/gi
  )
  for (const m of eggerSpaced) {
    push(`${m[1]}${m[2]}`)
  }

  const re =
    /\b([A-Z]{0,3}\d{2,5}[A-Z]{0,3}(?:ST\d+|FS\d+|PS\d+|SM|BS|PE|PW)?)\b/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(desc)) !== null) {
    push(m[1]!)
  }

  const dashed = desc.match(
    /\b([A-Z]{0,3}\d{2,5}[A-Z]{0,3})[\s\-_/]*(ST\d+|FS\d+|PS\d+|SM|BS)\b/gi
  )
  if (dashed) {
    for (const d of dashed) push(d)
  }

  return out
}

/** Gyártó / márka a számlaszövegből. */
export function extractBrandHints(
  description: string | null | undefined
): string[] {
  const lower = (description ?? '').toLowerCase()
  const brands = [
    'egger',
    'falco',
    'kaindl',
    'kronospan',
    'neotop',
    'evogloss',
    'hranipex'
  ]
  return brands.filter((b) => lower.includes(b))
}

export function materialDekorKeys(m: {
  kind: 'sheet' | 'linear' | 'accessory'
  name: string
  machineCode?: string | null
  thicknessMm?: number | null
  widthMm?: number | null
}): { exact: string; base: string } {
  const exact =
    m.kind === 'sheet'
      ? dekorFromMaterialCode(m.machineCode || m.name, m.thicknessMm)
      : dekorFromLinearName(m.name, m.widthMm)
  return { exact, base: dekorBase(exact) }
}

/** Invoice dekor vs anyag: pontos / alap / nincs. */
export function dekorMatchKind(
  invoiceKeys: string[],
  material: {
    kind: 'sheet' | 'linear' | 'accessory'
    name: string
    machineCode?: string | null
    thicknessMm?: number | null
    widthMm?: number | null
  }
): 'exact' | 'base' | null {
  if (!invoiceKeys.length) return null
  const { exact, base } = materialDekorKeys(material)
  const inv = new Set(invoiceKeys)
  const invBases = new Set(invoiceKeys.map(dekorBase))
  if (exact && inv.has(exact)) return 'exact'
  if (base && (inv.has(base) || invBases.has(base))) {
    if (exact && inv.has(exact)) return 'exact'
    return 'base'
  }
  const hay = dekorKey(`${material.machineCode ?? ''} ${material.name}`)
  for (const k of invoiceKeys) {
    if (k.length >= 4 && (hay === k || hay.startsWith(k) || hay.includes(k))) {
      return hay === k ? 'exact' : 'base'
    }
  }
  return null
}
