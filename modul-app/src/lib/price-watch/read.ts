import { primaryDecor, parseDims, decorDimsKey } from '@/lib/price-watch/decor'
import { dimsKey, normalizeText, normalizeUomToken } from '@/lib/price-watch/normalize'
import type {
  InvoiceUnit,
  MaterialKind,
  RawInvoiceLine,
  ReadResult,
  SupplierRules,
  UnitMeaning
} from '@/lib/price-watch/types'

const BOARD_WORDS_RE =
  /\b(butorlap|munkalap|asztallap|mdf|hdf|laminált|laminalt|faforgacs|panel)\b/
const LINEAR_WORDS_RE = /\b(munkalap|asztallap)\b/
const SHEET_WORDS_RE = /\b(butorlap|mdf|hdf|laminált|laminalt|faforgacs)\b/

function hufUnitPrice(line: RawInvoiceLine): number | null {
  const qty = line.quantity
  const net = line.lineNetHuf
  if (
    qty != null &&
    Number.isFinite(qty) &&
    qty > 0 &&
    net != null &&
    Number.isFinite(net) &&
    net > 0
  ) {
    return Math.round((net / qty) * 10000) / 10000
  }
  const u = line.unitPriceNet
  return u != null && Number.isFinite(u) && u > 0 ? u : null
}

function pickOwnCode(codes: string[], stripTrailing?: string): string | null {
  for (const c of codes) {
    let s = (c ?? '').trim()
    if (!s) continue
    // 8 jegyű = tipikus VTSZ / vámtarifa — nem termékazonosító
    if (/^\d{8}$/.test(s)) continue
    // Fa-Feri zaj a „OWN” mezőben
    if (/^(új!?|uj!?|készletes|keszletes|akciós|akcios|rendelésre|abs)$/i.test(s)) {
      continue
    }
    if (stripTrailing) {
      while (s.endsWith(stripTrailing)) s = s.slice(0, -stripTrailing.length)
    }
    if (s.length >= 3) return s
  }
  return null
}

function meaningFor(
  rules: SupplierRules,
  line: RawInvoiceLine
): UnitMeaning | null {
  const token = normalizeUomToken(line.unitOfMeasure, line.unitOfMeasureOwn)
  if (!token) return null
  if (rules.units[token]) return rules.units[token]
  // LINEAR_METER vs LINEARMETER
  const compact = token.replace(/_/g, '')
  for (const [k, v] of Object.entries(rules.units)) {
    if (k.replace(/_/g, '') === compact) return v
  }
  return null
}

function detectKind(
  rules: SupplierRules,
  description: string,
  dims: { lengthMm: number | null; widthMm: number | null }
): MaterialKind | null {
  const n = normalizeText(description)
  if (rules.kindFrom === 'dims') {
    if (dims.lengthMm != null && dims.lengthMm >= 3800) return 'linear'
    if (
      dims.lengthMm != null &&
      dims.widthMm != null &&
      dims.lengthMm >= 2500 &&
      dims.widthMm >= 1100
    ) {
      return 'sheet'
    }
    if (LINEAR_WORDS_RE.test(n)) return 'linear'
    if (SHEET_WORDS_RE.test(n) || BOARD_WORDS_RE.test(n)) return 'sheet'
    return null
  }
  // words (default) + ER-FA / Forest
  if (LINEAR_WORDS_RE.test(n) && !/\bvasalas\b/.test(n)) return 'linear'
  if (SHEET_WORDS_RE.test(n)) return 'sheet'
  if (BOARD_WORDS_RE.test(n)) return 'sheet'
  // méret alapján tartalék
  if (dims.lengthMm != null && dims.lengthMm >= 3800 && (dims.widthMm ?? 0) <= 1000) {
    return 'linear'
  }
  if (
    dims.lengthMm != null &&
    dims.widthMm != null &&
    dims.lengthMm >= 2500 &&
    dims.widthMm >= 1100
  ) {
    return 'sheet'
  }
  return null
}

function resolveUnit(
  meaning: UnitMeaning,
  kind: MaterialKind
): InvoiceUnit | 'cut_piece' | 'ignore' | null {
  if (meaning === 'cut_piece') return 'cut_piece'
  if (meaning === 'ignore') return 'ignore'
  if (meaning === 'fm') return 'fm'
  if (meaning === 'm2') return 'm2'
  if (meaning === 'sheet') return 'sheet'
  if (meaning === 'strand') return 'strand'
  if (meaning === 'sheet_or_strand') {
    return kind === 'linear' ? 'strand' : 'sheet'
  }
  return null
}

/**
 * Egy számlasor → egységes olvasás a beszállító szabálya szerint.
 */
export function readInvoiceLine(
  line: RawInvoiceLine,
  rules: SupplierRules
): ReadResult {
  const desc = (line.description ?? '').trim()
  const norm = normalizeText(desc)
  const dims = parseDims(desc)
  const decor = primaryDecor(desc, line.productCodes)
  const price = hufUnitPrice(line)
  const qty = line.quantity != null && line.quantity > 0 ? line.quantity : null

  for (const p of rules.skipPrefixes ?? []) {
    if (norm.startsWith(normalizeText(p)) || desc.toLowerCase().startsWith(p.toLowerCase())) {
      return { skip: 'fragment', decor, ...dims, unitPriceHuf: price, qty }
    }
  }
  // Forest [T] külön (prefix listában is, de biztosan)
  if (/^\s*\[t\]/i.test(desc)) {
    return { skip: 'fragment', decor, ...dims, unitPriceHuf: price, qty }
  }

  for (const w of rules.skipContains ?? []) {
    const nw = normalizeText(w)
    if (nw && norm.includes(nw)) {
      const service =
        /fuvar|dij|lerakas|terito|szolgaltatas|engedmeny|kedvezmeny/.test(nw) ||
        /fuvar|dij|lerakas|terito/.test(norm)
      return {
        skip: service ? 'service' : 'not_board',
        decor,
        ...dims,
        unitPriceHuf: price,
        qty
      }
    }
  }

  if (price == null) {
    return { skip: 'no_price', decor, ...dims, qty }
  }

  const kind = detectKind(rules, desc, dims)
  if (!kind) {
    return { skip: 'not_board', decor, ...dims, unitPriceHuf: price, qty }
  }
  // v1: csak táblás — munkalap / szálas később (Fa-Feri / ER-FA / Forest).
  if (rules.sheetOnly && kind === 'linear') {
    return { skip: 'not_board', kind, decor, ...dims, unitPriceHuf: price, qty }
  }
  // Vékony laminát / fólia (~0,8 mm) ne menjen táblásnak.
  if (
    rules.sheetOnly &&
    kind === 'sheet' &&
    dims.thicknessMm != null &&
    dims.thicknessMm > 0 &&
    dims.thicknessMm < 8
  ) {
    return { skip: 'not_board', kind, decor, ...dims, unitPriceHuf: price, qty }
  }

  const meaning = meaningFor(rules, line)
  if (!meaning) {
    return {
      skip: 'unknown_unit',
      kind,
      decor,
      ...dims,
      unitPriceHuf: price,
      qty
    }
  }
  const unit = resolveUnit(meaning, kind)
  if (unit === 'cut_piece') {
    return {
      skip: 'cut_piece',
      kind,
      decor,
      ...dims,
      unitPriceHuf: price,
      qty
    }
  }
  if (unit === 'ignore' || unit == null) {
    return {
      skip: 'unknown_unit',
      kind,
      decor,
      ...dims,
      unitPriceHuf: price,
      qty
    }
  }

  let key: string | null = null
  let productCode: string | null = null

  if (rules.keySource === 'product_code') {
    productCode = pickOwnCode(line.productCodes, rules.codeStripTrailing)
    key = productCode
  } else if (rules.keySource === 'decor_dims') {
    const dd = decorDimsKey(desc, line.productCodes)
    key = dd.key
  } else {
    key = norm || null
  }

  if (!key) {
    // tartalék: dekor+méret ha van
    const dk = dimsKey(dims.lengthMm, dims.widthMm, dims.thicknessMm)
    if (decor && dk) key = `${decor}|${dk}`
  }
  if (!key) {
    return {
      skip: 'no_key',
      kind,
      unit,
      decor,
      ...dims,
      unitPriceHuf: price,
      qty,
      productCode
    }
  }

  return {
    skip: null,
    key,
    kind,
    unit,
    decor,
    lengthMm: dims.lengthMm,
    widthMm: dims.widthMm,
    thicknessMm: dims.thicknessMm,
    unitPriceHuf: price,
    qty: qty ?? 1,
    productCode
  }
}
