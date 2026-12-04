export type TenantNavSettings = {
  tenant_id: string
  login: string | null
  password: string | null
  sign_key: string | null
  tax_number: string | null
  osa_enabled: boolean
  opg_enabled: boolean
  last_osa_sync_at: string | null
  last_opg_sync_at: string | null
  last_error: string | null
  last_error_at: string | null
}

export type NavCredentials = {
  login: string
  password: string
  signKey: string
  taxNumber: string
}

export type NavOutboundDigest = {
  invoiceNumber: string
  batchIndex: string
  invoiceOperation: string | null
  invoiceCategory: string | null
  invoiceIssueDate: string | null
  invoiceDeliveryDate: string | null
  invoiceNetAmountHuf: number | null
  invoiceVatAmountHuf: number | null
  customerTaxNumber: string | null
  originalInvoiceNumber: string | null
  currency: string | null
}

/** INBOUND digest — partner = supplier. */
export type NavInboundDigest = {
  invoiceNumber: string
  batchIndex: string
  invoiceOperation: string | null
  invoiceCategory: string | null
  invoiceIssueDate: string | null
  invoiceDeliveryDate: string | null
  invoiceNetAmountHuf: number | null
  invoiceVatAmountHuf: number | null
  supplierTaxNumber: string | null
  supplierName: string | null
  originalInvoiceNumber: string | null
  currency: string | null
  paymentDate: string | null
}

export type BejovoDayRow = {
  day: string
  invoiceNet: number
  invoiceVat: number
  invoiceCount: number
  invoiceStornoNet: number
}

export type BejovoSupplierRow = {
  key: string
  label: string
  taxNumber: string | null
  invoiceNet: number
  invoiceVat: number
  invoiceCount: number
  /** Részesedés a időszak nettójából (0–100). */
  sharePct: number
}

export type BejovoSummary = {
  from: string
  to: string
  dateAxis: 'issue' | 'delivery'
  invoiceNet: number
  invoiceVat: number
  invoiceCount: number
  invoiceStornoNet: number
  invoiceStornoCount: number
  allDays: BejovoDayRow[]
  days: BejovoDayRow[]
  suppliers: BejovoSupplierRow[]
  totalDays: number
}

/** Ügyvezetői KPI-k a bejövő riporthoz. */
export type BejovoExecMetrics = {
  top5SharePct: number | null
  activeSuppliers: number
  avgInvoiceNet: number | null
  stornoRatePct: number | null
  suppliersFor80Pct: number | null
  newSuppliers: number | null
}

export type BejovoSeasonMonth = {
  year: number
  month: number
  label: string
  invoice: number
  hasData: boolean
}

export type NavOpgReceipt = {
  cashRegisterId: string
  fileNumber: number | null
  receiptNo: string
  dts: string
  sumGross: number
  payCash: number
  payCard: number
  cnc: string
}

export type ForgalomDayRow = {
  day: string
  receiptGross: number
  receiptCount: number
  /** Érvényes nyugták medián bruttója aznap. */
  medianBasket: number | null
  /**
   * Összesített készpénz bruttó: OPG FE1 + számla CASH (net+ÁFA).
   */
  payCash: number
  /**
   * Összesített kártya bruttó: OPG FE2 + számla CARD (net+ÁFA).
   */
  payCard: number
  /** Számla TRANSFER / OTHER / VOUCHER bruttó (net+ÁFA). */
  payTransfer: number
  receiptStorno: number
  invoiceNet: number
  invoiceVat: number
  invoiceCount: number
  invoiceStornoNet: number
  /**
   * Napi árbevétel (aznapi befolyó): payCash + payCard.
   * Átutalásos számla szándékosan kimarad.
   */
  dayRevenueGross: number
}

export type ForgalomSummary = {
  from: string
  to: string
  dateAxis: 'issue' | 'delivery'
  receiptGross: number
  receiptCount: number
  /** Érvényes nyugták medián bruttója (tipikus kosár). */
  medianBasket: number | null
  payCash: number
  payCard: number
  payTransfer: number
  invoiceNet: number
  invoiceCount: number
  invoiceStornoNet: number
  dayRevenueGross: number
  /** Chart: ascending by day */
  allDays: ForgalomDayRow[]
  /** Table page: descending */
  days: ForgalomDayRow[]
  totalDays: number
}

export type ForgalomRangeKey = '7' | '30' | 'mtd'

export type ForgalomView = 'glance' | 'month' | 'year'

export type ForgalomWeekdayRow = {
  weekday: number
  label: string
  avgBolt: number
  avgInvoice: number
  daysWithBolt: number
  closed: boolean
}

export type ForgalomSeasonMonth = {
  year: number
  month: number
  label: string
  bolt: number
  invoice: number
  hasData: boolean
}

export type ForgalomHeatCell = {
  hour: number
  value: number
}

export type ForgalomHeatRow = {
  weekday: number
  label: string
  cells: ForgalomHeatCell[]
  total: number
}
