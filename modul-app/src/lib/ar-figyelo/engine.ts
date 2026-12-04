import {
  PRICE_DELTA_EPS_PCT,
  type EngineResult,
  type InvoiceLineInput,
  type MaterialRef,
  type PriceUnit
} from '@/lib/ar-figyelo/types'

/** Ékezet nélküli, kisbetűs leíráson fut — így a `\b` megbízható. */
const NOISE_RE =
  /\b(fuvar|szallitas|kiszallit|raklap|gongyoleg|csomagol|engedmeny|kedvezmeny|utanvet|kerekites|potdij|dij\b(?!\s*\/)|kezelesi|elrakas|elhelyezes|egyeb koltseg|szolgaltatas|berleti|potjegy|betetdij|logisztik|energiapotlek|uzemanyag ?potlek)/

const DISCOUNT_RE = /\b(engedmeny|kedvezmeny|rabatt|discount|bonus)/

/** Most nem kezeljük (élzáró / vízzáró / accessory jelleg) — nem párosítandó listára. */
const DEFERRED_RE =
  /\b(vizzaro|elzaro|elfoli|abs\b|hranipex\s*el\b|kantni|kantband|edge\s*band|kiegeszito|pant\b|zsaner|fogantyu|labazat)/

const FRAGMENT_RE = /\[t\]|\btoredek\b|\bcut.?to.?size\b/

/** Teljes tábla alsó mérethátár (mm) — offline audit. */
export const FULL_SHEET_MIN_MM = 2000

export function normalizeDescKey(raw: string | null | undefined): string {
  return (raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
}

/**
 * Forest / NAV cikkkereső kulcsok: összes productCode + leírásbeli 8–14 jegyű szám.
 * (VTSZ gyakran első; saját cikk hátrébb vagy csak a leírásban.)
 */
const INVOICE_SKU_IN_DESC_RE = /\b(\d{8,14})\b/g

export function invoiceLookupCodes(line: {
  productCodes?: string[] | null
  description?: string | null
}): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const push = (raw: string) => {
    const c = raw.trim().toLowerCase()
    if (!c || seen.has(c)) return
    seen.add(c)
    out.push(c)
  }
  for (const c of line.productCodes ?? []) push(String(c))
  const desc = line.description ?? ''
  for (const m of desc.matchAll(INVOICE_SKU_IN_DESC_RE)) {
    if (m[1]) push(m[1])
  }
  return out
}

/** accessories.sku index: első találat bármely lookup kódra. */
export function matchAccessoryBySku(
  skuIndex: Map<string, string>,
  line: {
    productCodes?: string[] | null
    description?: string | null
  }
): { accessoryId: string; matchedCode: string } | null {
  if (skuIndex.size === 0) return null
  for (const code of invoiceLookupCodes(line)) {
    const id = skuIndex.get(code)
    if (id) return { accessoryId: id, matchedCode: code }
  }
  return null
}

/** Párosító / ignore csoportkulcs: Forest-szerű szám → egyéb kód → név. */
export function lineGroupKey(line: {
  description?: string | null
  productCodes?: string[]
}): string {
  const lookups = invoiceLookupCodes(line)
  // VTSZ tipikusan 8 jegy; Forest cikk 9–14 → hosszabb számot preferáljuk
  const forestLike =
    lookups.find((c) => /^\d{9,14}$/.test(c)) ??
    lookups.find((c) => /^\d{8,14}$/.test(c))
  if (forestLike) return `code:${forestLike}`
  if (lookups[0]) return `code:${lookups[0]}`
  const desc = normalizeDescKey(line.description)
  if (desc) return `desc:${desc}`
  return 'unknown'
}

/** Számla szintű engedmény sor (negatív összeg, kód nélkül). */
export function isDiscountLine(line: InvoiceLineInput): boolean {
  const net = line.lineNetHuf ?? line.unitPriceNet
  if (net == null || !Number.isFinite(net) || net >= 0) return false
  return DISCOUNT_RE.test(normalizeDescKey(line.description))
}

/**
 * Engedmény sorok arányos szétosztása: szorzó a többi sor nettójára.
 * null, ha nincs engedmény vagy a szorzó gyanús (50% alatti / 1 feletti).
 */
export function invoiceDiscountFactor(lines: InvoiceLineInput[]): number | null {
  let discount = 0
  let positive = 0
  for (const l of lines) {
    const net = l.lineNetHuf
    if (net == null || !Number.isFinite(net)) continue
    if (isDiscountLine(l)) discount += net
    else if (net > 0) positive += net
  }
  if (discount >= 0 || positive <= 0) return null
  const factor = 1 + discount / positive
  if (!(factor >= 0.5 && factor < 1)) return null
  return Math.round(factor * 10000) / 10000
}

export function isNoiseLine(
  line: InvoiceLineInput,
  ignorePatterns?: string[]
): string | null {
  const desc = line.description?.trim() ?? ''
  if (!desc && line.unitPriceNet == null) return 'empty_line'
  const norm = normalizeDescKey(desc)
  if (NOISE_RE.test(norm)) return 'noise_keyword'
  // Van cikkszám (NAV kód VAGY leírásbeli Forest-szerű szám) → ne deferred
  const hasCode = invoiceLookupCodes(line).length > 0
  if (!hasCode && DEFERRED_RE.test(norm)) return 'deferred_category'
  if (FRAGMENT_RE.test(norm)) return 'fragment_sheet'
  if (ignorePatterns?.length) {
    const key = lineGroupKey(line)
    const hay = `${normalizeDescKey(desc)} ${key}`
    for (const p of ignorePatterns) {
      const n = normalizeDescKey(p)
      if (n && hay.includes(n)) return 'user_ignored'
    }
  }
  if (line.unitPriceNet == null || !Number.isFinite(line.unitPriceNet)) {
    return 'missing_unit_price'
  }
  if (line.unitPriceNet <= 0) return 'non_positive_price'
  return null
}

export function sheetAreaM2(lengthMm: number, widthMm: number): number | null {
  if (!Number.isFinite(lengthMm) || !Number.isFinite(widthMm)) return null
  if (lengthMm <= 0 || widthMm <= 0) return null
  return (lengthMm / 1000) * (widthMm / 1000)
}

export function isFullSheetSize(lengthMm: number, widthMm: number): boolean {
  const a = Math.max(lengthMm, widthMm)
  const b = Math.min(lengthMm, widthMm)
  return a >= FULL_SHEET_MIN_MM && b >= 1000
}

/** Ft/lap → Ft/m² (kerekítve egészre, mint a törzs). */
export function sheetUnitPriceToFtM2(
  unitPriceNet: number,
  lengthMm: number,
  widthMm: number
): number | null {
  if (!isFullSheetSize(lengthMm, widthMm)) return null
  const area = sheetAreaM2(lengthMm, widthMm)
  if (area == null || area <= 0) return null
  return Math.round(unitPriceNet / area)
}

export function deltaPct(
  oldPrice: number | null,
  proposed: number
): number | null {
  if (oldPrice == null || oldPrice <= 0) return null
  return Math.round(((proposed - oldPrice) / oldPrice) * 1000) / 10
}

export function normalizeUom(raw: string | null | undefined): string {
  return (raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, '')
}

function isPieceUom(uom: string): boolean {
  // normalizeUom után: ékezet/szóköz nélkül
  return (
    uom === '' ||
    uom === 'piece' ||
    uom === 'db' ||
    uom === 'darab' ||
    uom === 'pcs' ||
    uom === 'pair' ||
    uom === 'tabla' ||
    uom === 'lap' ||
    uom === 'szal' ||
    uom === 'karton' ||
    uom === 'csomag'
  )
}

function isM2Uom(uom: string): boolean {
  return (
    uom === 'm2' ||
    uom === 'nm' ||
    uom === 'sqm' ||
    uom === 'square_meter' ||
    uom === 'squaremeter' ||
    uom.includes('m2') ||
    uom.includes('negyzet') ||
    uom.includes('square')
  )
}

function isMeterUom(uom: string): boolean {
  // SQUARE_METER / CUBIC_METER ne essen meter ágba
  if (isM2Uom(uom) || uom.includes('cubic') || uom.includes('kobmeter')) {
    return false
  }
  return (
    uom === 'm' ||
    uom === 'fm' ||
    uom === 'meter' ||
    uom === 'metre' ||
    uom === 'folyometer' ||
    uom === 'mtr' ||
    uom === 'linear_meter' ||
    uom === 'linearmeter' ||
    uom.includes('linear_meter') ||
    (uom.includes('meter') && !uom.includes('square') && !uom.includes('kilo')) ||
    (uom.includes('metre') && !uom.includes('square')) ||
    uom.endsWith('fm')
  )
}

/**
 * Már syncelt NAV sor: unit_of_measure='OWN' (own szöveg elveszett).
 * Forest/ER-FA minta: törtszám qty → fm; egész qty → db/tábla.
 */
export function coerceOwnUomHint(
  uom: string,
  quantity: number | null
): 'fm' | 'db' | null {
  if (uom !== 'own') return null
  if (quantity == null || !Number.isFinite(quantity) || quantity <= 0) {
    return null
  }
  // 8.2 fm vs 2 db
  if (!Number.isInteger(quantity)) return 'fm'
  return 'db'
}

const STRAND_RATIO_LO = 0.85
const STRAND_RATIO_HI = 1.15

function nearLengthFactor(ratio: number, lengthM: number): boolean {
  if (!Number.isFinite(ratio) || ratio <= 0 || lengthM < 2) return false
  return ratio >= lengthM * STRAND_RATIO_LO && ratio <= lengthM * STRAND_RATIO_HI
}

/**
 * Linear: törzs `purchase_price_net` a UI-n mindig Ft/m (még stock_unit=db mellett is).
 * Ha old/proposed ~ length_m szorzó → az egyik oldal teljes szál ár.
 *
 * - Cél Ft/m: a szál oldalt ÷ L
 * - Cél Ft/db: az fm oldalt × L
 */
export function alignLinearFmVsStrand(input: {
  oldPriceNet: number | null
  proposedPriceNet: number
  lengthMm: number | null
  priceUnit: PriceUnit
}): {
  oldPriceNet: number | null
  proposedPriceNet: number
  alignNote: string | null
  stillSuspect: boolean
} {
  const proposed = input.proposedPriceNet
  const old = input.oldPriceNet
  const lengthM =
    input.lengthMm != null && input.lengthMm > 0
      ? input.lengthMm / 1000
      : null

  if (
    (input.priceUnit !== 'ft_m' && input.priceUnit !== 'ft_db') ||
    lengthM == null ||
    old == null ||
    old <= 0 ||
    proposed <= 0
  ) {
    return {
      oldPriceNet: old,
      proposedPriceNet: proposed,
      alignNote: null,
      stillSuspect: false
    }
  }

  const oldOverProp = old / proposed
  const propOverOld = proposed / old
  const soft =
    (oldOverProp >= lengthM * 0.7 && oldOverProp <= lengthM * 1.3) ||
    (propOverOld >= lengthM * 0.7 && propOverOld <= lengthM * 1.3)

  if (input.priceUnit === 'ft_m') {
    // Törzs = teljes szál, javaslat = Ft/m → old ÷ L
    if (nearLengthFactor(oldOverProp, lengthM)) {
      return {
        oldPriceNet: Math.round(old / lengthM),
        proposedPriceNet: proposed,
        alignNote: 'aligned_old_strand_to_fm',
        stillSuspect: false
      }
    }
    // Javaslat = teljes szál, törzs = Ft/m → proposed ÷ L
    if (nearLengthFactor(propOverOld, lengthM)) {
      return {
        oldPriceNet: old,
        proposedPriceNet: Math.round(proposed / lengthM),
        alignNote: 'aligned_proposed_strand_to_fm',
        stillSuspect: false
      }
    }
  } else {
    // ft_db: törzs gyakran Ft/m a form szerint — × L → Ft/db
    if (nearLengthFactor(propOverOld, lengthM)) {
      return {
        oldPriceNet: Math.round(old * lengthM),
        proposedPriceNet: proposed,
        alignNote: 'aligned_old_fm_to_db',
        stillSuspect: false
      }
    }
    if (nearLengthFactor(oldOverProp, lengthM)) {
      return {
        oldPriceNet: old,
        proposedPriceNet: Math.round(proposed * lengthM),
        alignNote: 'aligned_proposed_fm_to_db',
        stillSuspect: false
      }
    }
  }

  return {
    oldPriceNet: old,
    proposedPriceNet: proposed,
    alignNote: null,
    stillSuspect: soft
  }
}

/**
 * Linear törzs Ft/m (fm) vagy Ft/db.
 * Offline minta: fm | db/tábla×L | m²÷szélesség → mindig összevethető egységár.
 */
export function linearProposedPrice(
  line: Pick<
    InvoiceLineInput,
    'unitPriceNet' | 'unitOfMeasure' | 'quantity' | 'lineNetHuf'
  >,
  material: MaterialRef
): { price: number; unit: PriceUnit } | { error: string } {
  const unitPriceNet = line.unitPriceNet
  if (unitPriceNet == null || !Number.isFinite(unitPriceNet) || unitPriceNet <= 0) {
    return { error: 'missing_unit_price' }
  }

  const rawUom = normalizeUom(line.unitOfMeasure)
  const qty =
    line.quantity != null && Number.isFinite(line.quantity) && line.quantity > 0
      ? line.quantity
      : null
  const lineNet =
    line.lineNetHuf != null && Number.isFinite(line.lineNetHuf) && line.lineNetHuf > 0
      ? line.lineNetHuf
      : null

  const ownHint = coerceOwnUomHint(rawUom, qty)
  const uom = ownHint ?? rawUom

  const stock = material.stockUnit ?? 'fm'
  const lengthM =
    material.lengthMm != null && material.lengthMm > 0
      ? material.lengthMm / 1000
      : null
  const widthM =
    material.widthMm != null && material.widthMm > 0
      ? material.widthMm / 1000
      : null

  const mismatch = (): { error: string } => ({
    error: `linear_uom_mismatch:${(line.unitOfMeasure ?? '').trim() || 'üres'}`
  })

  if (stock === 'fm') {
    // 1) Számla már folyóméter
    if (isMeterUom(uom)) {
      const fromLine =
        lineNet != null && qty != null ? Math.round(lineNet / qty) : null
      return {
        price: fromLine ?? Math.round(unitPriceNet),
        unit: 'ft_m'
      }
    }

    // 2) db / tábla / szál → Ft/db ÷ hossz(m) = Ft/m
    if (isPieceUom(uom)) {
      if (lengthM == null || lengthM <= 0) {
        return { error: 'linear_length_invalid' }
      }
      const piecePrice =
        lineNet != null && qty != null
          ? lineNet / qty
          : unitPriceNet
      return {
        price: Math.round(piecePrice / lengthM),
        unit: 'ft_m'
      }
    }

    // 3) m² → fm = m² / szélesség(m); Ft/m = net/fm (vagy Ft/m² × szélesség)
    if (isM2Uom(uom)) {
      if (widthM == null || widthM <= 0) {
        return { error: 'linear_width_missing' }
      }
      if (lineNet != null && qty != null) {
        const fm = qty / widthM
        if (fm <= 0) return mismatch()
        return { price: Math.round(lineNet / fm), unit: 'ft_m' }
      }
      // unitPrice = Ft/m² → Ft/m = Ft/m² × szélesség(m)
      return {
        price: Math.round(unitPriceNet * widthM),
        unit: 'ft_m'
      }
    }

    return mismatch()
  }

  // stock db — törzs Ft/db
  if (isPieceUom(uom)) {
    const piecePrice =
      lineNet != null && qty != null ? lineNet / qty : unitPriceNet
    return { price: Math.round(piecePrice), unit: 'ft_db' }
  }
  if (isMeterUom(uom) && lengthM != null && lengthM > 0) {
    return { price: Math.round(unitPriceNet * lengthM), unit: 'ft_db' }
  }
  return mismatch()
}

/** Accessories: egységár Ft/db (lineNet/qty ha van). */
export function accessoryProposedPrice(
  line: Pick<
    InvoiceLineInput,
    'unitPriceNet' | 'quantity' | 'lineNetHuf'
  >
): { price: number; unit: PriceUnit } | { error: string } {
  const unitPriceNet = line.unitPriceNet
  if (
    unitPriceNet == null ||
    !Number.isFinite(unitPriceNet) ||
    unitPriceNet <= 0
  ) {
    return { error: 'missing_unit_price' }
  }
  const qty =
    line.quantity != null && Number.isFinite(line.quantity) && line.quantity > 0
      ? line.quantity
      : null
  const lineNet =
    line.lineNetHuf != null &&
    Number.isFinite(line.lineNetHuf) &&
    line.lineNetHuf > 0
      ? line.lineNetHuf
      : null
  const fromLine =
    lineNet != null && qty != null ? Math.round(lineNet / qty) : null
  return {
    price: fromLine ?? Math.round(unitPriceNet),
    unit: 'ft_db'
  }
}

export function primaryProductCode(line: InvoiceLineInput): string | null {
  const code = line.productCodes.find((c) => c.trim().length > 0)
  return code?.trim() || null
}

/**
 * Forintos egységár: sor nettó HUF ÷ mennyiség (deviza és soron belüli
 * kedvezmény is benne), különben a számla egységára.
 */
export function hufUnitPrice(line: InvoiceLineInput): number | null {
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
    return net / qty
  }
  const u = line.unitPriceNet
  return u != null && Number.isFinite(u) && u > 0 ? u : null
}

export function evaluateInvoiceLine(input: {
  line: InvoiceLineInput
  mapped: MaterialRef | null
  ignorePatterns?: string[]
  /** A felhasználó visszahozta a kihagyott listáról — zajszűrő nem fut. */
  bypassNoise?: boolean
}): EngineResult {
  if (input.bypassNoise) {
    const p = input.line.unitPriceNet
    if (p == null || !Number.isFinite(p)) {
      return { status: 'skipped_noise', skipReason: 'missing_unit_price' }
    }
    if (p <= 0) return { status: 'skipped_noise', skipReason: 'non_positive_price' }
  } else {
    const noise = isNoiseLine(input.line, input.ignorePatterns)
    if (noise) return { status: 'skipped_noise', skipReason: noise }
  }

  const unitPrice = hufUnitPrice(input.line) ?? input.line.unitPriceNet!
  const mapped = input.mapped

  if (!mapped) {
    return { status: 'needs_match', skipReason: 'no_map' }
  }

  if (!mapped.active) {
    return { status: 'skipped_noise', skipReason: 'inactive_material', material: mapped }
  }

  let proposed: number
  let unit: PriceUnit

  if (mapped.kind === 'sheet') {
    const L = mapped.lengthMm
    const W = mapped.widthMm
    if (L == null || W == null) {
      return {
        status: 'needs_match',
        skipReason: 'sheet_dims_missing',
        proposedPriceNet: Math.round(unitPrice),
        priceUnit: 'unknown'
      }
    }
    if (!isFullSheetSize(L, W)) {
      return {
        status: 'skipped_noise',
        skipReason: 'not_full_sheet',
        material: mapped
      }
    }
    const ftM2 = isM2Uom(normalizeUom(input.line.unitOfMeasure))
      ? Math.round(unitPrice)
      : sheetUnitPriceToFtM2(unitPrice, L, W)
    if (ftM2 == null) {
      return { status: 'needs_match', skipReason: 'sheet_normalize_failed' }
    }
    proposed = ftM2
    unit = 'ft_m2'
  } else if (mapped.kind === 'accessory') {
    const acc = accessoryProposedPrice(input.line)
    if ('error' in acc) {
      return { status: 'needs_match', skipReason: acc.error }
    }
    proposed = acc.price
    unit = acc.unit
  } else {
    // linear árfigyelő: purchase_price_net a UI-n Ft/m — stock_unit=db mellett is
    // Fm-re normalizálunk (készlet db maradhat máshol).
    const lin = linearProposedPrice(input.line, {
      ...mapped,
      stockUnit: 'fm'
    })
    if ('error' in lin) {
      return { status: 'needs_match', skipReason: lin.error }
    }
    proposed = lin.price
    unit = lin.unit
  }

  let old = mapped.purchasePriceNet
  let alignNote: string | null = null

  if (
    mapped.kind === 'linear' &&
    (unit === 'ft_m' || unit === 'ft_db')
  ) {
    const aligned = alignLinearFmVsStrand({
      oldPriceNet: old,
      proposedPriceNet: proposed,
      lengthMm: mapped.lengthMm,
      priceUnit: unit
    })
    if (aligned.stillSuspect) {
      return {
        status: 'needs_match',
        skipReason: 'linear_unit_suspect',
        proposedPriceNet: proposed,
        priceUnit: unit
      }
    }
    old = aligned.oldPriceNet
    proposed = aligned.proposedPriceNet
    alignNote = aligned.alignNote
  }

  const d = deltaPct(old, proposed)
  if (d != null && Math.abs(d) < PRICE_DELTA_EPS_PCT) {
    return {
      status: 'skipped_noise',
      skipReason: alignNote ?? 'delta_below_eps',
      material: mapped,
      oldPriceNet: old,
      proposedPriceNet: proposed,
      priceUnit: unit,
      deltaPct: d
    }
  }

  return {
    status: 'pending',
    material: mapped,
    oldPriceNet: old,
    proposedPriceNet: proposed,
    priceUnit: unit,
    deltaPct: d,
    skipReason: alignNote ?? undefined
  }
}

export function priceUnitLabel(unit: PriceUnit): string {
  switch (unit) {
    case 'ft_m2':
      return 'Ft/m²'
    case 'ft_m':
      return 'Ft/m'
    case 'ft_db':
      return 'Ft/db'
    default:
      return 'Ft'
  }
}

/** Embernek olvasható skip / needs_match ok. */
export function humanizeSkipReason(reason: string | null | undefined): string {
  if (reason != null && reason.startsWith('linear_uom_mismatch:')) {
    const raw = reason.slice('linear_uom_mismatch:'.length)
    return `A számla mértékegysége nem értelmezhető: „${raw}” (várható: fm / db / m²). Ha OWN, futtasd újra a NAV szinkront.`
  }
  switch (reason) {
    case 'no_map':
      return 'Nincs beszállítói párosítás'
    case 'sheet_dims_missing':
      return 'Az anyagon hiányzik a méret (hossz/szélesség)'
    case 'sheet_normalize_failed':
      return 'A számlás árat nem tudtuk Ft/m²-re váltani'
    case 'not_full_sheet':
      return 'Nem teljes táblaméret — kihagyva'
    case 'linear_uom_mismatch':
      return 'A számla mértékegysége nem egyezik a törzzsel (fm / db / m²)'
    case 'linear_length_invalid':
      return 'Érvénytelen szálhossz a törzsön'
    case 'linear_width_missing':
      return 'A munkalap szélessége hiányzik a törzsből (m² → fm váltáshoz)'
    case 'linear_unit_suspect':
      return 'Gyanús egység: Ft/m és teljes szál ár keveredhet — ellenőrizd a törzs / számla MEG-et'
    case 'aligned_old_strand_to_fm':
      return 'A törzsár teljes szálnak tűnt — Ft/m-re igazítva az összevetéshez'
    case 'aligned_proposed_strand_to_fm':
      return 'A javasolt ár teljes szálnak tűnt — Ft/m-re igazítva'
    case 'aligned_old_fm_to_db':
      return 'A törzsár Ft/m-nek tűnt — teljes szál (Ft/db) egységre igazítva'
    case 'aligned_proposed_fm_to_db':
      return 'A javasolt ár Ft/m-nek tűnt — teljes szál (Ft/db) egységre igazítva'
    case 'delta_below_eps':
      return 'Az árkülönbség elhanyagolható'
    case 'inactive_material':
      return 'Az anyag inaktív'
    case 'accessory_not_enabled':
      return 'Kiegészítő árfigyelés még nincs (régi javaslat)'
    case 'user_ignored':
      return 'Kihagyásra jelölve'
    case 'superseded':
      return 'Újabb számla felülírta'
    case 'older_invoice':
      return 'Régebbi számla, mint a legutóbb rögzített ár'
    case 'previously_dismissed':
      return 'Ezt az árat korábban már elutasítottad'
    case 'merged_same_invoice':
      return 'Ugyanazon a számlán több sorban — átlagárral számoltunk'
    case 'reverted':
      return 'Visszavonva'
    case 'user_restored':
      return 'Visszahozva a kihagyottak közül'
    case 'discount_applied':
      return 'A számla engedményét arányosan levontuk'
    case 'empty_line':
      return 'Üres sor'
    case 'missing_unit_price':
      return 'Nincs egységár a számlán'
    case 'non_positive_price':
      return 'Nulla vagy negatív ár'
    case 'missing_invoice_line':
      return 'Hiányzik a számla tétel'
    case 'deferred_category':
      return 'Most nem kezelt kategória (pl. élzáró)'
    case 'noise_keyword':
      return 'Zaj / költség tétel'
    case 'fragment_sheet':
      return 'Töredék tábla'
    case null:
    case undefined:
    case '':
      return 'Ismeretlen ok'
    default:
      return reason
  }
}

export function deltaLabel(
  oldPrice: number | null,
  proposed: number
): 'drágább' | 'olcsóbb' | 'új ár' | 'ugyanannyi' {
  if (oldPrice == null) return 'új ár'
  if (proposed > oldPrice) return 'drágább'
  if (proposed < oldPrice) return 'olcsóbb'
  return 'ugyanannyi'
}
