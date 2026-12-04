export type MaterialKind = 'sheet' | 'linear'

/** Mire vonatkozik a számlán az egységár. */
export type InvoiceUnit = 'sheet' | 'strand' | 'fm' | 'm2'

export type PriceUnit = 'ft_m2' | 'ft_m'

export type SkipReason =
  | 'not_board'
  | 'fragment'
  | 'service'
  | 'cut_piece'
  | 'unknown_unit'
  | 'no_price'
  | 'no_key'

export type KeySource = 'product_code' | 'decor_dims' | 'description'

/** Egység-token → jelentés a szabályban. */
export type UnitMeaning =
  | 'sheet'
  | 'strand'
  | 'sheet_or_strand'
  | 'fm'
  | 'm2'
  | 'cut_piece'
  | 'ignore'

export type KindFrom = 'words' | 'dims' | 'code_prefix'

export type SupplierRules = {
  /** Mi azonosítja a terméket. */
  keySource: KeySource
  /** Cikkszám végéről levágandó jelek (pl. "."). */
  codeStripTrailing?: string
  /** uom token (nagybetű, trim) → jelentés. */
  units: Record<string, UnitMeaning>
  /** Leírás elején → fragment (pl. "[T]"). */
  skipPrefixes?: string[]
  /** Normalizált leírásban → service / not_board. */
  skipContains?: string[]
  /** Táblás vs szálas felismerés. */
  kindFrom: KindFrom
  /** |Δ| felett suspect (nem pending). */
  outlierPct: number
  /** Ha true: linear + vékony (<8 mm) → skip (Fa-Feri / ER-FA / Forest v1). */
  sheetOnly?: boolean
}

export type RawInvoiceLine = {
  lineIndex: number
  description: string | null
  quantity: number | null
  unitOfMeasure: string | null
  unitOfMeasureOwn: string | null
  unitPriceNet: number | null
  lineNetHuf: number | null
  /** OWN/EAN/OTHER — VTSZ nélkül. */
  productCodes: string[]
}

export type ReadOk = {
  skip: null
  key: string
  kind: MaterialKind
  unit: InvoiceUnit
  decor: string | null
  lengthMm: number | null
  widthMm: number | null
  thicknessMm: number | null
  unitPriceHuf: number
  qty: number
  productCode: string | null
}

export type ReadSkip = {
  skip: SkipReason
  key?: string | null
  kind?: MaterialKind | null
  unit?: InvoiceUnit | null
  decor?: string | null
  lengthMm?: number | null
  widthMm?: number | null
  thicknessMm?: number | null
  unitPriceHuf?: number | null
  qty?: number | null
  productCode?: string | null
}

export type ReadResult = ReadOk | ReadSkip

export const PRICE_DELTA_EPS_PCT = 2
export const PRICE_WATCH_PAGE = '/ar-figyelo' as const
/** Kézi „Frissítés most”: utolsó ~3 hónap. Cron marad 14 nap. */
export const PRICE_WATCH_MANUAL_DAYS = 90
export const PRICE_WATCH_MAX_INVOICES = 250
