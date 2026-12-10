export type SoftSheetDirection = 'in' | 'out'

export type SoftSheetSourceType = 'nav_inbound' | 'opti_order' | 'manual_soft'

export type SoftBalanceRow = {
  sheetMaterialId: string
  materialName: string
  softQty: number
  /** Becsült nettó érték: soft × Ft/m² × tábla m². */
  estimatedValueHuf: number | null
  lastSupplierId: string | null
  lastSupplierName: string | null
}

export type SoftMovementRow = {
  id: string
  createdAt: string
  direction: SoftSheetDirection
  qtySheets: number
  sourceType: SoftSheetSourceType
  supplierId: string | null
  supplierName: string | null
  invoiceNumber: string | null
  invoiceDate: string | null
  quoteId: string | null
  /** Opti OUT: megrendelésszám a quote-ból. */
  orderNumber: string | null
  note: string | null
}

/** Soft ledger oldal sor (anyaggal). */
export type SoftLedgerRow = SoftMovementRow & {
  sheetMaterialId: string
  materialName: string
}

export type SoftLedgerSummary = {
  softQty: number
  inQty: number
  outQty: number
  estimatedValueHuf: number | null
}

export type SoftKpiSummary = {
  totalSoftQty: number
  estimatedValueHuf: number | null
}

export type SoftSupplierFacet = {
  id: string
  name: string
  materialCount: number
}

export type SoftMonthBucket = {
  /** 1–12 */
  month: number
  inQty: number
  outQty: number
  invoiceCount: number
}

export type SoftMaterialYearSummary = {
  year: number
  softQty: number
  estimatedValueHuf: number | null
  inQty: number
  outQty: number
  invoiceCount: number
  months: SoftMonthBucket[]
}
