export const AR_FIGYELO_PAGE = '/ar-figyelo' as const

export const MATERIAL_KINDS = ['sheet', 'linear', 'accessory'] as const
export type MaterialKind = (typeof MATERIAL_KINDS)[number]

export const PRICE_UNITS = ['ft_m2', 'ft_m', 'ft_db', 'unknown'] as const
export type PriceUnit = (typeof PRICE_UNITS)[number]

export const PROPOSAL_STATUSES = [
  'pending',
  'accepted',
  'dismissed',
  'needs_match',
  'skipped_noise'
] as const
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number]

/** Δ alatt nem kerül döntős listára. */
export const PRICE_DELTA_EPS_PCT = 2

/** Ennyi % felett extra megerősítés. */
export const PRICE_DELTA_CONFIRM_PCT = 15

/** Rules: LLM nélkül elfogadható tipp. */
export const AI_MATCH_RULES_HIGH = 0.85
/** Rules: LLM zóna alsó. */
export const AI_MATCH_RULES_LOW = 0.45
/** Top1−top2 ennyi alatt LLM (bizonytalan). */
export const AI_MATCH_RULES_MARGIN = 0.08
/** Bulk „biztos” elfogadás küszöb. */
export const AI_MATCH_BULK_MIN = 0.9

export type AiMatchStatus =
  | 'suggested'
  | 'accepted'
  | 'rejected'
  | 'failed'

export type AiMatchSource = 'rules' | 'llm'

export type ParsedDims = {
  thicknessMm: number | null
  lengthMm: number | null
  widthMm: number | null
  tokens: string[]
  kindHint: 'sheet' | 'linear' | null
}

export type AiMatchCandidate = {
  id: string
  kind: 'sheet' | 'linear' | 'accessory'
  name: string
  machineCode?: string | null
  sku?: string | null
  lengthMm: number | null
  widthMm: number | null
  thicknessMm: number | null
  manufacturerName?: string | null
  confidence: number
  reason: string
  dimsHint?: string | null
}

export type InvoiceLineInput = {
  lineIndex: number
  description: string | null
  quantity: number | null
  unitOfMeasure: string | null
  unitPriceNet: number | null
  lineNetHuf: number | null
  productCodes: string[]
}

export type MaterialRef = {
  kind: MaterialKind
  id: string
  name: string
  purchasePriceNet: number | null
  lengthMm: number | null
  widthMm: number | null
  stockUnit: 'db' | 'fm' | null
  active: boolean
}

export type EngineResult =
  | {
      status: 'skipped_noise'
      skipReason: string
      material?: MaterialRef
      oldPriceNet?: number | null
      proposedPriceNet?: number
      priceUnit?: PriceUnit
      deltaPct?: number | null
    }
  | {
      status: 'needs_match'
      skipReason?: string
      proposedPriceNet?: number
      priceUnit?: PriceUnit
    }
  | {
      status: 'pending'
      material: MaterialRef
      oldPriceNet: number | null
      proposedPriceNet: number
      priceUnit: PriceUnit
      deltaPct: number | null
      /** pl. aligned_old_strand_to_fm — UI hint, nem zaj */
      skipReason?: string
    }
