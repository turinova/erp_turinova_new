/**
 * Rendelési vonalkód: R-B = Korpusz (kézi), R-T = Turinova (kiadáskor).
 * Semmilyen művelet nem írhatja felül a már kiosztott kódot (DB RPC + app).
 */

export type QuoteBarcodeKind = 'turinova' | 'korpusz' | 'other' | 'empty'

/** Korpusz: R-B + pontosan 5 számjegy (pl. R-B29492). */
export const KORPUSZ_BARCODE_RE = /^R-B\d{5}$/i

/**
 * Turinova: R-T + számjegyek.
 * Új kiosztás: R-T00001 (5 számjegy). Régi R-T1 is Turinova-nak számít.
 */
export const TURINOVA_BARCODE_RE = /^R-T\d+$/i

export function normalizeQuoteBarcode(raw: string | null | undefined): string {
  return (raw ?? '').trim().toUpperCase()
}

export function quoteBarcodeKind(
  raw: string | null | undefined
): QuoteBarcodeKind {
  const s = normalizeQuoteBarcode(raw)
  if (!s) return 'empty'
  if (TURINOVA_BARCODE_RE.test(s)) return 'turinova'
  if (KORPUSZ_BARCODE_RE.test(s)) return 'korpusz'
  return 'other'
}

export function isTurinovaBarcode(raw: string | null | undefined): boolean {
  return quoteBarcodeKind(raw) === 'turinova'
}

export function isKorpuszBarcode(raw: string | null | undefined): boolean {
  return quoteBarcodeKind(raw) === 'korpusz'
}

/** Korpusz R-B validáció — eltérésnél soft warning a dialógusban. */
export function validateKorpuszBarcode(
  raw: string
): { ok: true; barcode: string } | { ok: false; message: string } {
  const barcode = normalizeQuoteBarcode(raw)
  if (!barcode) {
    return { ok: false, message: 'A Korpusz vonalkód kötelező.' }
  }
  if (/^R-T/i.test(barcode)) {
    return {
      ok: false,
      message:
        'R-T kódot nem lehet kézzel megadni — azt a rendszer az első kiadáskor osztja.'
    }
  }
  if (!KORPUSZ_BARCODE_RE.test(barcode)) {
    return {
      ok: false,
      message: 'Korpusz vonalkód: R-B és pontosan 5 számjegy (pl. R-B29492).'
    }
  }
  return { ok: true, barcode }
}

/** Soft hint, ha R-B alakú, de nem 5 számjegy. */
export function korpuszBarcodeWarning(raw: string): string | null {
  const s = normalizeQuoteBarcode(raw)
  if (!s) return null
  if (KORPUSZ_BARCODE_RE.test(s)) return null
  if (/^R-B/i.test(s)) {
    return 'A Korpusz kód általában R-B + 5 számjegy. Ellenőrizd.'
  }
  if (/^\d{5}$/.test(s)) {
    return 'Hiányzik az R-B előtag? Várt forma: R-B + 5 számjegy.'
  }
  return 'Ez nem tipikus Korpusz vonalkód (R-B + 5 számjegy).'
}

/** clearQuoteProduction: R-T soha; R-B csak ha nincs kiadott terv. */
export function shouldClearBarcodeOnUnassign(input: {
  barcode: string | null | undefined
  maxKiadas: number
}): boolean {
  const kind = quoteBarcodeKind(input.barcode)
  if (kind === 'empty') return true
  if (kind === 'turinova') return false
  if (kind === 'korpusz') return input.maxKiadas < 1
  // Egyéb kézi kód: mint R-B — csak kiadás nélkül.
  return input.maxKiadas < 1
}

/** R-B kézi javítás: csak ha még nincs kiadott terv. */
export function canEditKorpuszBarcode(maxKiadas: number): boolean {
  return maxKiadas < 1
}
