import type { SupabaseClient } from '@supabase/supabase-js'

import {
  normalizePanthelyOldal,
  type PanthelyOldal
} from '@/lib/opti/panel-draft'
import type { PricingMode } from '@/lib/opti/quote-calculations'
import { normalizeSzogCorners } from '@/lib/opti/szogvagas-preview'
import { listQuoteFees, type QuoteFeeRow } from '@/lib/quotes/fee-totals'
import {
  listQuoteAccessories,
  type QuoteAccessoryRow
} from '@/lib/quotes/accessory-totals'
import type { PaymentStatus } from '@/lib/quotes/payment-labels'
import { getOrderShareFirstOpenedAt } from '@/lib/order-status/record-open'
import {
  parseAutoProformaStatus,
  type AutoProformaStatus
} from '@/lib/partner/auto-proforma-rules'
import type { KioskCustomerMatch } from '@/lib/kiosk/customer-match-rules'

export type QuoteKioskInfo = {
  submitted_at: string
  guest_name: string | null
  guest_phone: string | null
  guest_email: string | null
  consent_at: string | null
  customer_match: KioskCustomerMatch | null
}

function parseKioskCustomerMatch(raw: unknown): KioskCustomerMatch | null {
  return raw === 'phone' ||
    raw === 'phone_multiple' ||
    raw === 'created' ||
    raw === 'created_renamed'
    ? raw
    : null
}

export type QuoteStatus =
  | 'draft'
  | 'ordered'
  | 'in_production'
  | 'ready'
  | 'finished'
  | 'cancelled'

/** Opti visszatöltés / mentés — csak ezek a státuszok. */
export function isQuoteEditableInOpti(status: QuoteStatus): boolean {
  return status === 'draft' || status === 'ordered'
}

export type QuotePaymentRow = {
  id: string
  amount: number
  payment_method_id: string | null
  payment_method_name: string
  comment: string | null
  payment_date: string
  created_by_label: string | null
  void_reason: string | null
}

export type QuotePaymentEventRow = {
  id: string
  event_type: 'recorded' | 'voided' | 'corrected' | 'note'
  source: string
  amount: number | null
  payment_method_name: string | null
  previous_amount: number | null
  previous_payment_method_name: string | null
  note: string | null
  created_by_label: string | null
  created_at: string
  quote_payment_id: string | null
}

export type QuoteListItem = {
  id: string
  quote_number: string
  order_number: string | null
  status: QuoteStatus
  payment_status: PaymentStatus
  source: string
  portal_submitted_at: string | null
  kiosk_submitted_at: string | null
  project_name: string | null
  total_gross: number
  currency: string
  updated_at: string
  customer_id: string | null
  customer_name: string
  customer_email: string | null
  customer_mobile: string | null
  panel_quantity: number
  archived_at: string | null
}

export type QuoteDetail = {
  id: string
  quote_number: string
  order_number: string | null
  status: QuoteStatus
  payment_status: PaymentStatus
  source: string
  portal_submitted_at: string | null
  /** Bolti kiosk leadás (source = kiosk); staff detail select. */
  kiosk: QuoteKioskInfo | null
  preferred_payment_method_id: string | null
  preferred_payment_method_name: string | null
  preferred_payment_method_comment: string | null
  /** Partner átutalás → automatikus díjbekérő állapota (staff select). */
  auto_proforma_status: AutoProformaStatus | null
  auto_proforma_note: string | null
  pricing_mode: PricingMode
  currency: string
  total_net: number
  total_vat: number
  total_gross: number
  fees_total_net: number
  fees_total_vat: number
  fees_total_gross: number
  accessories_total_net: number
  accessories_total_vat: number
  accessories_total_gross: number
  final_total_gross: number
  comment: string | null
  project_name: string | null
  created_at: string
  updated_at: string
  panel_quantity: number
  total_paid: number
  payments: QuotePaymentRow[]
  /** Append-only befizetés napló (legújabb elöl). */
  payment_events: QuotePaymentEventRow[]
  fees: QuoteFeeRow[]
  accessories: QuoteAccessoryRow[]
  production_machine_id: string | null
  production_date: string | null
  /** Ígért / várható kész nap (pult; ügyfélnek még nem). */
  planned_ready_date: string | null
  barcode: string | null
  production_machine_name: string | null
  /** Kész-értesítő SMS utolsó sikeres küldése (stamp). */
  ready_notification_sent_at: string | null
  /** Státusz link (/r) első valódi megnyitása — SMS után. */
  status_link_first_opened_at: string | null
  cancelled_at: string | null
  cancelled_by_label: string | null
  cancel_reason: string | null
  cancel_note: string | null
  finished_at: string | null
  reopened_at: string | null
  reopened_by_label: string | null
  reopen_reason: string | null
  reopen_note: string | null
  archived_at: string | null
  archived_by_label: string | null
  customer: {
    id: string
    name: string
    email: string | null
    mobile: string | null
    billing_name: string | null
    billing_country: string
    billing_city: string | null
    billing_postal_code: string | null
    billing_street: string | null
    billing_house_number: string | null
    billing_tax_number: string | null
    billing_company_reg_number: string | null
  }
  panels: Array<{
    id: string
    sheet_material_id: string
    material_name: string
    material_machine_code: string | null
    grain_mm: number
    cross_mm: number
    quantity: number
    label: string | null
    edge_a_code: string | null
    edge_b_code: string | null
    edge_c_code: string | null
    edge_d_code: string | null
    edge_ferde_code: string | null
    duplungolas: boolean
    szogvagas: boolean
    szogvagas_corners: Array<{
      corner: 'TL' | 'TR' | 'BL' | 'BR'
      alongGrainMm: number
      alongCrossMm: number
    }>
    szog_kind: 'trapezoid' | 'triangle' | null
    szog_trap_short_mm: number | null
    szog_trap_axis: 'grain' | 'cross' | null
    panthelyfuras_quantity: number
    panthelyfuras_oldal: PanthelyOldal | null
  }>
  material_lines: Array<{
    id: string
    material_name: string
    pricing_method: string
    boards_charged: number
    charged_sqm: number
    waste_multi: number
    board_grain_mm: number
    board_cross_mm: number
    /** Tört ÁFA kulcs (0.27). */
    vat_rate: number | null
    material_net: number
    material_gross: number
    edge_length_m: number
    edge_net: number
    edge_gross: number
    cutting_length_m: number
    cutting_net: number
    cutting_gross: number
    total_gross: number
    edges: Array<{
      edge_name: string
      length_m: number
      gross_price: number
    }>
    services: Array<{
      service_type: 'duplungolas' | 'szogvagas' | 'panthelyfuras'
      quantity: number
      unit: string
      unit_price_net: number
      net_price: number
      vat_amount: number
      gross_price: number
    }>
  }>
  edge_summary: Array<{
    material_name: string
    edge_name: string
    length_m: number
  }>
}

export type QuoteListParams = {
  tenantId: string
  status?: QuoteStatus | 'all'
  paymentStatus?: PaymentStatus | 'all'
  q?: string
  /** Ügyfél detail: csak ehhez a customer_id-hoz. */
  customerId?: string
  /** Inclusive lower bound on updated_at (ISO). */
  createdFrom?: string
  /**
   * status=all esetén cancelled kihagyása (ügyfél tab default).
   * Explicit status szűrő felülírja.
   */
  excludeCancelled?: boolean
  /**
   * false (default): csak nem archív.
   * true: csak archív.
   */
  archivedOnly?: boolean
  /** Csak adott forrás (pl. kiosk inbox szűrő). */
  source?: 'kiosk'
  page?: number
  limit?: number
}

export type CustomerQuotesSummary = {
  quoteCount: number
  draftCount: number
  orderCount: number
  totalGross: number
  /** Σ remaining not_paid+partial (payments alapján). */
  openDue: number
}

export type QuoteListResult = {
  rows: QuoteListItem[]
  total: number
  page: number
  limit: number
}

export async function listQuotes(
  supabase: SupabaseClient,
  params: QuoteListParams
): Promise<QuoteListResult> {
  const page = Math.max(1, params.page ?? 1)
  const limit = Math.min(50, Math.max(1, params.limit ?? 25))
  const from = (page - 1) * limit
  const to = from + limit - 1

  let query = supabase
    .from('quotes')
    .select(
      `
      id,
      quote_number,
      order_number,
      status,
      payment_status,
      source,
      portal_submitted_at,
      kiosk_submitted_at,
      project_name,
      total_gross,
      final_total_gross,
      currency,
      updated_at,
      archived_at,
      customer_id,
      customers ( name, email, mobile ),
      quote_panels ( quantity )
    `,
      { count: 'estimated' }
    )
    .eq('tenant_id', params.tenantId)
    .is('deleted_at', null)
    // Partner portal: unsubmitted drafts stay hidden from staff until submit
    .or('source.neq.portal,portal_submitted_at.not.is.null')

  if (params.archivedOnly) {
    query = query.not('archived_at', 'is', null)
  } else {
    query = query.is('archived_at', null)
  }

  if (params.status && params.status !== 'all') {
    query = query.eq('status', params.status)
  } else if (params.status === 'all') {
    if (params.excludeCancelled) {
      query = query.neq('status', 'cancelled')
    }
  } else {
    // Legacy listázók: status nélkül → csak piszkozat
    query = query.eq('status', 'draft')
  }

  if (params.paymentStatus && params.paymentStatus !== 'all') {
    query = query.eq('payment_status', params.paymentStatus)
  }

  if (params.customerId) {
    query = query.eq('customer_id', params.customerId)
  }

  if (params.source) {
    query = query.eq('source', params.source)
  }

  if (params.createdFrom) {
    query = query.gte('updated_at', params.createdFrom)
  }

  const q = params.q?.trim()
  if (q) {
    const safe = q.replace(/[%_,]/g, '')
    if (safe) {
      if (params.customerId) {
        query = query.or(
          `quote_number.ilike.%${safe}%,order_number.ilike.%${safe}%,project_name.ilike.%${safe}%`
        )
      } else {
        const { data: customerMatches } = await supabase
          .from('customers')
          .select('id')
          .eq('tenant_id', params.tenantId)
          .is('deleted_at', null)
          .or(`name.ilike.%${safe}%,mobile.ilike.%${safe}%`)
          .limit(100)

        const customerIds = (customerMatches ?? []).map((c) => c.id)
        const base = `quote_number.ilike.%${safe}%,order_number.ilike.%${safe}%,project_name.ilike.%${safe}%,kiosk_guest_name.ilike.%${safe}%,kiosk_guest_phone.ilike.%${safe}%`
        query = query.or(
          customerIds.length > 0
            ? `${base},customer_id.in.(${customerIds.join(',')})`
            : base
        )
      }
    }
  }

  const { data, error, count } = await query
    .order('updated_at', { ascending: false })
    .range(from, to)

  if (error) {
    console.error('listQuotes', error.message)
    throw new Error('Nem sikerült betölteni az árajánlatokat.')
  }

  const rows: QuoteListItem[] = (data ?? []).map((row) => {
    const customers = row.customers as
      | { name: string; email: string | null; mobile: string | null }
      | { name: string; email: string | null; mobile: string | null }[]
      | null
    const customer = Array.isArray(customers) ? customers[0] : customers
    const panels = (row.quote_panels ?? []) as Array<{ quantity: number }>
    const panelQuantity = panels.reduce(
      (sum, p) => sum + (Number(p.quantity) || 0),
      0
    )
    return {
      id: row.id,
      quote_number: row.quote_number,
      order_number: row.order_number,
      status: row.status as QuoteStatus,
      payment_status: (row.payment_status ?? 'not_paid') as PaymentStatus,
      source: row.source ?? 'opti',
      portal_submitted_at: row.portal_submitted_at ?? null,
      kiosk_submitted_at:
        (row.kiosk_submitted_at as string | null | undefined) ?? null,
      project_name: (row.project_name as string | null) ?? null,
      total_gross: Number(row.final_total_gross ?? row.total_gross),
      currency: row.currency,
      updated_at: row.updated_at,
      customer_id: (row.customer_id as string | null) ?? null,
      customer_name: customer?.name ?? '—',
      customer_email: customer?.email ?? null,
      customer_mobile: customer?.mobile ?? null,
      panel_quantity: panelQuantity,
      archived_at: (row.archived_at as string | null) ?? null
    }
  })

  return { rows, total: count ?? 0, page, limit }
}

/**
 * Ügyfél lapszabászat KPI — szűrőktől független.
 * Nyitott tartozás: not_paid/partial sorok remaining-je (quote_payments).
 */
export async function getCustomerQuotesSummary(
  supabase: SupabaseClient,
  params: { tenantId: string; customerId: string }
): Promise<CustomerQuotesSummary> {
  const empty: CustomerQuotesSummary = {
    quoteCount: 0,
    draftCount: 0,
    orderCount: 0,
    totalGross: 0,
    openDue: 0
  }

  const { data: quotes, error } = await supabase
    .from('quotes')
    .select(
      'id, status, payment_status, final_total_gross, total_gross, order_number, source, portal_submitted_at'
    )
    .eq('tenant_id', params.tenantId)
    .eq('customer_id', params.customerId)
    .is('deleted_at', null)
    .is('archived_at', null)
    .neq('status', 'cancelled')
    .or('source.neq.portal,portal_submitted_at.not.is.null')

  if (error) {
    console.error('getCustomerQuotesSummary quotes', error.message)
    throw new Error('Nem sikerült betölteni az ügyfél lapszabászat összesítőt.')
  }

  const rows = (quotes ?? []) as {
    id: string
    status: string
    payment_status: string | null
    final_total_gross: number | null
    total_gross: number | null
    order_number: string | null
  }[]

  if (rows.length === 0) return empty

  const openIds = rows
    .filter(
      (r) =>
        r.payment_status === 'not_paid' || r.payment_status === 'partial'
    )
    .map((r) => r.id)

  const paidByQuote = new Map<string, number>()
  if (openIds.length > 0) {
    const { data: payments, error: payErr } = await supabase
      .from('quote_payments')
      .select('quote_id, amount')
      .in('quote_id', openIds)
      .is('deleted_at', null)

    if (payErr) {
      console.error('getCustomerQuotesSummary payments', payErr.message)
      throw new Error('Nem sikerült betölteni az ügyfél lapszabászat összesítőt.')
    }

    for (const p of payments ?? []) {
      const id = p.quote_id as string
      const amt = Number(p.amount) || 0
      paidByQuote.set(id, (paidByQuote.get(id) ?? 0) + amt)
    }
  }

  let totalGross = 0
  let openDue = 0
  let draftCount = 0

  for (const r of rows) {
    const gross = Number(r.final_total_gross ?? r.total_gross) || 0
    totalGross += gross
    if (r.status === 'draft') draftCount += 1
    if (
      r.payment_status === 'not_paid' ||
      r.payment_status === 'partial'
    ) {
      const paid = paidByQuote.get(r.id) ?? 0
      openDue += Math.max(0, gross - paid)
    }
  }

  const orderCount = rows.filter(
    (r) => Boolean(r.order_number) || r.status !== 'draft'
  ).length

  return {
    quoteCount: rows.length,
    draftCount,
    orderCount,
    totalGross: Math.round(totalGross),
    openDue: Math.round(openDue)
  }
}

export async function getQuoteDetail(
  supabase: SupabaseClient,
  tenantId: string,
  id: string,
  options?: {
    /** Partner: elküldetlen portal draft is betölthető */
    allowUnsubmittedPortal?: boolean
    /** Partner: nincs quote_payments RLS */
    skipPayments?: boolean
  }
): Promise<QuoteDetail | null> {
  // Dynamic select breaks Supabase codegen inference — cast result.
  const selectCols = options?.skipPayments
    ? `
      id,
      quote_number,
      order_number,
      status,
      payment_status,
      source,
      pricing_mode,
      currency,
      total_net,
      total_vat,
      total_gross,
      fees_total_net,
      fees_total_vat,
      fees_total_gross,
      accessories_total_net,
      accessories_total_vat,
      accessories_total_gross,
      final_total_gross,
      comment,
      project_name,
      created_at,
      updated_at,
      production_machine_id,
      production_date,
      planned_ready_date,
      barcode,
      ready_notification_sent_at,
      cancelled_at,
      cancelled_by_label_snapshot,
      cancel_reason,
      cancel_note,
      finished_at,
      reopened_at,
      reopened_by_label_snapshot,
      reopen_reason,
      reopen_note,
      archived_at,
      archived_by_label_snapshot,
      portal_submitted_at,
      preferred_payment_method_id,
      preferred_payment_method_name,
      preferred_payment_method_comment,
      billing_name_snapshot,
      billing_country_snapshot,
      billing_city_snapshot,
      billing_postal_code_snapshot,
      billing_street_snapshot,
      billing_house_number_snapshot,
      billing_tax_number_snapshot,
      customers (
        id,
        name,
        email,
        mobile,
        billing_name,
        billing_country,
        billing_city,
        billing_postal_code,
        billing_street,
        billing_house_number,
        billing_tax_number,
        billing_company_reg_number
      ),
      quote_panels (
        id,
        sheet_material_id,
        grain_mm,
        cross_mm,
        quantity,
        label,
        sort_index,
        duplungolas,
        szogvagas,
        szogvagas_corners,
        szog_kind,
        szog_trap_short_mm,
        szog_trap_axis,
        panthelyfuras_quantity,
        panthelyfuras_oldal,
        sheet_materials ( name, machine_code ),
        edge_a:edge_materials!quote_panels_edge_a_id_fkey ( machine_code ),
        edge_b:edge_materials!quote_panels_edge_b_id_fkey ( machine_code ),
        edge_c:edge_materials!quote_panels_edge_c_id_fkey ( machine_code ),
        edge_d:edge_materials!quote_panels_edge_d_id_fkey ( machine_code ),
        edge_ferde:edge_materials!quote_panels_edge_ferde_id_fkey ( machine_code )
      ),
      quote_material_lines (
        id,
        material_name,
        pricing_method,
        boards_charged,
        charged_sqm,
        waste_multi,
        board_grain_mm,
        board_cross_mm,
        vat_rate,
        material_net,
        material_gross,
        edge_length_m,
        edge_net,
        edge_gross,
        cutting_length_m,
        cutting_net,
        cutting_gross,
        total_gross,
        quote_edge_lines (
          edge_name,
          length_m,
          gross_price
        ),
        quote_service_lines (
          service_type,
          quantity,
          unit,
          unit_price_net,
          net_price,
          vat_amount,
          gross_price
        )
      )
    `
    : `
      id,
      quote_number,
      order_number,
      status,
      payment_status,
      source,
      pricing_mode,
      currency,
      total_net,
      total_vat,
      total_gross,
      fees_total_net,
      fees_total_vat,
      fees_total_gross,
      accessories_total_net,
      accessories_total_vat,
      accessories_total_gross,
      final_total_gross,
      comment,
      project_name,
      created_at,
      updated_at,
      production_machine_id,
      production_date,
      planned_ready_date,
      barcode,
      ready_notification_sent_at,
      cancelled_at,
      cancelled_by_label_snapshot,
      cancel_reason,
      cancel_note,
      finished_at,
      reopened_at,
      reopened_by_label_snapshot,
      reopen_reason,
      reopen_note,
      archived_at,
      archived_by_label_snapshot,
      portal_submitted_at,
      kiosk_submitted_at,
      kiosk_guest_name,
      kiosk_guest_phone,
      kiosk_guest_email,
      kiosk_consent_at,
      kiosk_customer_match,
      preferred_payment_method_id,
      preferred_payment_method_name,
      preferred_payment_method_comment,
      auto_proforma_status,
      auto_proforma_note,
      billing_name_snapshot,
      billing_country_snapshot,
      billing_city_snapshot,
      billing_postal_code_snapshot,
      billing_street_snapshot,
      billing_house_number_snapshot,
      billing_tax_number_snapshot,
      production_machines ( name ),
      customers (
        id,
        name,
        email,
        mobile,
        billing_name,
        billing_country,
        billing_city,
        billing_postal_code,
        billing_street,
        billing_house_number,
        billing_tax_number,
        billing_company_reg_number
      ),
      quote_panels (
        id,
        sheet_material_id,
        grain_mm,
        cross_mm,
        quantity,
        label,
        sort_index,
        duplungolas,
        szogvagas,
        szogvagas_corners,
        szog_kind,
        szog_trap_short_mm,
        szog_trap_axis,
        panthelyfuras_quantity,
        panthelyfuras_oldal,
        sheet_materials ( name, machine_code ),
        edge_a:edge_materials!quote_panels_edge_a_id_fkey ( machine_code ),
        edge_b:edge_materials!quote_panels_edge_b_id_fkey ( machine_code ),
        edge_c:edge_materials!quote_panels_edge_c_id_fkey ( machine_code ),
        edge_d:edge_materials!quote_panels_edge_d_id_fkey ( machine_code ),
        edge_ferde:edge_materials!quote_panels_edge_ferde_id_fkey ( machine_code )
      ),
      quote_material_lines (
        id,
        material_name,
        pricing_method,
        boards_charged,
        charged_sqm,
        waste_multi,
        board_grain_mm,
        board_cross_mm,
        vat_rate,
        material_net,
        material_gross,
        edge_length_m,
        edge_net,
        edge_gross,
        cutting_length_m,
        cutting_net,
        cutting_gross,
        total_gross,
        quote_edge_lines (
          edge_name,
          length_m,
          gross_price
        ),
        quote_service_lines (
          service_type,
          quantity,
          unit,
          unit_price_net,
          net_price,
          vat_amount,
          gross_price
        )
      )
    `

  const quoteQuery = supabase
    .from('quotes')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .select(selectCols as any)
    .eq('tenant_id', tenantId)
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle()

  const paymentsSelectFull =
    'id, amount, payment_method_id, payment_method_name, comment, payment_date, created_by_label, void_reason'
  const paymentsSelectLean =
    'id, amount, payment_method_id, payment_method_name, comment, payment_date'

  const paymentsQuery = options?.skipPayments
    ? Promise.resolve({ data: null as null, error: null })
    : supabase
        .from('quote_payments')
        .select(paymentsSelectFull)
        .eq('quote_id', id)
        .eq('tenant_id', tenantId)
        .is('deleted_at', null)
        .order('payment_date', { ascending: true })

  const paymentEventsQuery = options?.skipPayments
    ? Promise.resolve({ data: null as null, error: null })
    : supabase
        .from('quote_payment_events')
        .select(
          'id, event_type, source, amount, payment_method_name, previous_amount, previous_payment_method_name, note, created_by_label, created_at, quote_payment_id'
        )
        .eq('quote_id', id)
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })

  const feesQuery = listQuoteFees(supabase, tenantId, id).catch((err) => {
    console.error('getQuoteDetail fees', err)
    throw err
  })

  const accessoriesQuery = listQuoteAccessories(supabase, tenantId, id).catch(
    (err) => {
      console.error('getQuoteDetail accessories', err)
      throw err
    }
  )

  const [
    { data: rawData, error },
    paymentsResult,
    paymentEventsResult,
    fees,
    accessories,
    statusLinkFirstOpenedAt
  ] = await Promise.all([
    quoteQuery,
    paymentsQuery,
    paymentEventsQuery,
    feesQuery,
    accessoriesQuery,
    getOrderShareFirstOpenedAt(supabase, {
      tenantId,
      kind: 'quote',
      refId: id
    })
  ])

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = rawData as any

  if (error) {
    console.error('getQuoteDetail', error.message)
    throw new Error('Nem sikerült betölteni az árajánlatot.')
  }
  if (!data) return null

  // Unsubmitted partner portal drafts are invisible to staff until submit
  if (
    !options?.allowUnsubmittedPortal &&
    data.source === 'portal' &&
    data.portal_submitted_at == null
  ) {
    return null
  }

  let payments: QuotePaymentRow[] = []
  let payment_events: QuotePaymentEventRow[] = []
  let total_paid = 0

  if (!options?.skipPayments) {
    let paymentsRaw: Record<string, unknown>[] | null =
      (paymentsResult.data as Record<string, unknown>[] | null) ?? null
    if (paymentsResult.error) {
      const msg = paymentsResult.error.message || ''
      if (/created_by_label|void_reason|column/i.test(msg)) {
        console.warn('getQuoteDetail payments fallback lean', msg)
        const lean = await supabase
          .from('quote_payments')
          .select(paymentsSelectLean)
          .eq('quote_id', id)
          .eq('tenant_id', tenantId)
          .is('deleted_at', null)
          .order('payment_date', { ascending: true })
        if (lean.error) {
          console.error('getQuoteDetail payments', lean.error.message)
          throw new Error('Nem sikerült betölteni a befizetéseket.')
        }
        paymentsRaw = (lean.data as Record<string, unknown>[] | null) ?? null
      } else {
        console.error('getQuoteDetail payments', msg)
        throw new Error('Nem sikerült betölteni a befizetéseket.')
      }
    }

    payments = (paymentsRaw ?? []).map((row) => {
      const p = row as {
        id: string
        amount: number | string
        payment_method_id?: string | null
        payment_method_name: string
        comment: string | null
        payment_date: string
        created_by_label?: string | null
        void_reason?: string | null
      }
      return {
        id: p.id,
        amount: Number(p.amount),
        payment_method_id: p.payment_method_id ?? null,
        payment_method_name: p.payment_method_name,
        comment: p.comment,
        payment_date: p.payment_date,
        created_by_label: p.created_by_label?.trim() || null,
        void_reason: p.void_reason?.trim() || null
      }
    })
    total_paid = Math.round(
      payments.reduce((sum, p) => sum + p.amount, 0)
    )

    // Migráció előtt: tábla hiány → üres lista, ne dobjon 500-at.
    if (paymentEventsResult.error) {
      const msg = paymentEventsResult.error.message || ''
      if (
        /quote_payment_events|schema cache|does not exist|PGRST/i.test(msg)
      ) {
        console.warn('getQuoteDetail payment_events', msg)
        payment_events = []
      } else {
        console.error('getQuoteDetail payment_events', msg)
        throw new Error('Nem sikerült betölteni a fizetési tevékenységet.')
      }
    } else {
      const eventTypes = new Set([
        'recorded',
        'voided',
        'corrected',
        'note'
      ])
      payment_events = ((paymentEventsResult.data ?? []) as {
        id: string
        event_type: string
        source: string
        amount: number | null
        payment_method_name: string | null
        previous_amount: number | null
        previous_payment_method_name: string | null
        note: string | null
        created_by_label: string | null
        created_at: string
        quote_payment_id: string | null
      }[])
        .filter((e) => eventTypes.has(e.event_type))
        .map((e) => ({
          id: e.id,
          event_type: e.event_type as QuotePaymentEventRow['event_type'],
          source: e.source,
          amount: e.amount == null ? null : Number(e.amount),
          payment_method_name: e.payment_method_name,
          previous_amount:
            e.previous_amount == null ? null : Number(e.previous_amount),
          previous_payment_method_name: e.previous_payment_method_name,
          note: e.note?.trim() || null,
          created_by_label: e.created_by_label?.trim() || null,
          created_at: e.created_at,
          quote_payment_id: e.quote_payment_id
        }))
    }
  }

  const customers = data.customers as
    | {
        id: string
        name: string
        email: string | null
        mobile: string | null
        billing_name: string | null
        billing_country: string
        billing_city: string | null
        billing_postal_code: string | null
        billing_street: string | null
        billing_house_number: string | null
        billing_tax_number: string | null
        billing_company_reg_number: string | null
      }
    | {
        id: string
        name: string
        email: string | null
        mobile: string | null
        billing_name: string | null
        billing_country: string
        billing_city: string | null
        billing_postal_code: string | null
        billing_street: string | null
        billing_house_number: string | null
        billing_tax_number: string | null
        billing_company_reg_number: string | null
      }[]
    | null
  const customer = Array.isArray(customers) ? customers[0] : customers
  if (!customer) return null

  type EdgeRef = { machine_code: string } | { machine_code: string }[] | null

  function edgeCode(ref: EdgeRef): string | null {
    const row = Array.isArray(ref) ? ref[0] : ref
    const code = row?.machine_code?.trim()
    return code || null
  }

  const panelsRaw = (data.quote_panels ?? []) as Array<{
    id: string
    sheet_material_id: string
    grain_mm: number
    cross_mm: number
    quantity: number
    label: string | null
    sort_index: number
    duplungolas?: boolean | null
    szogvagas?: boolean | null
    szogvagas_corners?: unknown
    szog_kind?: string | null
    szog_trap_short_mm?: number | null
    szog_trap_axis?: string | null
    panthelyfuras_quantity?: number | null
    panthelyfuras_oldal?: string | null
    sheet_materials:
      | { name: string; machine_code: string }
      | { name: string; machine_code: string }[]
      | null
    edge_a: EdgeRef
    edge_b: EdgeRef
    edge_c: EdgeRef
    edge_d: EdgeRef
    edge_ferde: EdgeRef
  }>

  // Explicit QuoteDetail['panels'] — nélküle TS a ternary literálokat string-re szélesíti.
  const panels: QuoteDetail['panels'] = [...panelsRaw]
    .sort((a, b) => a.sort_index - b.sort_index)
    .map((p) => {
      const sm = Array.isArray(p.sheet_materials)
        ? p.sheet_materials[0]
        : p.sheet_materials
      return {
        id: p.id,
        sheet_material_id: p.sheet_material_id,
        material_name: sm?.name ?? '—',
        material_machine_code: sm?.machine_code?.trim() || null,
        grain_mm: p.grain_mm,
        cross_mm: p.cross_mm,
        quantity: p.quantity,
        label: p.label,
        edge_a_code: edgeCode(p.edge_a),
        edge_b_code: edgeCode(p.edge_b),
        edge_c_code: edgeCode(p.edge_c),
        edge_d_code: edgeCode(p.edge_d),
        edge_ferde_code: edgeCode(p.edge_ferde),
        duplungolas: Boolean(p.duplungolas),
        szogvagas: Boolean(p.szogvagas),
        szogvagas_corners: normalizeSzogCorners(p.szogvagas_corners),
        szog_kind:
          p.szog_kind === 'triangle' || p.szog_kind === 'trapezoid'
            ? p.szog_kind
            : null,
        szog_trap_short_mm:
          Number(p.szog_trap_short_mm) > 0
            ? Math.round(Number(p.szog_trap_short_mm))
            : null,
        szog_trap_axis:
          p.szog_trap_axis === 'grain' || p.szog_trap_axis === 'cross'
            ? p.szog_trap_axis
            : null,
        panthelyfuras_quantity: Number(p.panthelyfuras_quantity) || 0,
        panthelyfuras_oldal: normalizePanthelyOldal(p.panthelyfuras_oldal)
      }
    })

  const panelQuantity = panels.reduce((sum, p) => sum + p.quantity, 0)

  const linesRaw = (data.quote_material_lines ?? []) as Array<{
    id: string
    material_name: string
    pricing_method: string
    boards_charged: number
    charged_sqm: number
    waste_multi: number
    board_grain_mm: number
    board_cross_mm: number
    vat_rate: number | string | null
    material_net: number
    material_gross: number
    edge_length_m: number
    edge_net: number
    edge_gross: number
    cutting_length_m: number
    cutting_net: number
    cutting_gross: number
    total_gross: number
    quote_edge_lines: Array<{
      edge_name: string
      length_m: number
      gross_price: number
    }> | null
    quote_service_lines: Array<{
      service_type: string
      quantity: number
      unit: string
      unit_price_net: number
      net_price: number
      vat_amount: number
      gross_price: number
    }> | null
  }>

  const material_lines = linesRaw.map((line) => ({
    id: line.id,
    material_name: line.material_name,
    pricing_method: line.pricing_method,
    boards_charged: line.boards_charged,
    charged_sqm: Number(line.charged_sqm),
    waste_multi: Number(line.waste_multi) || 1,
    board_grain_mm: line.board_grain_mm,
    board_cross_mm: line.board_cross_mm,
    vat_rate: line.vat_rate == null ? null : Number(line.vat_rate),
    material_net: Number(line.material_net),
    material_gross: Number(line.material_gross),
    edge_length_m: Number(line.edge_length_m),
    edge_net: Number(line.edge_net),
    edge_gross: Number(line.edge_gross),
    cutting_length_m: Number(line.cutting_length_m),
    cutting_net: Number(line.cutting_net),
    cutting_gross: Number(line.cutting_gross),
    total_gross: Number(line.total_gross),
    edges: (line.quote_edge_lines ?? []).map((e) => ({
      edge_name: e.edge_name,
      length_m: Number(e.length_m),
      gross_price: Number(e.gross_price)
    })),
    services: (line.quote_service_lines ?? [])
      .filter(
        (s) =>
          s.service_type === 'duplungolas' ||
          s.service_type === 'szogvagas' ||
          s.service_type === 'panthelyfuras'
      )
      .map((s) => ({
        service_type: s.service_type as
          | 'duplungolas'
          | 'szogvagas'
          | 'panthelyfuras',
        quantity: Number(s.quantity),
        unit: s.unit || (s.service_type === 'duplungolas' ? 'm²' : 'db'),
        unit_price_net: Number(s.unit_price_net),
        net_price: Number(s.net_price),
        vat_amount: Number(s.vat_amount),
        gross_price: Number(s.gross_price)
      }))
  }))

  const edge_summary = material_lines.flatMap((line) =>
    line.edges.map((e) => ({
      material_name: line.material_name,
      edge_name: e.edge_name,
      length_m: e.length_m
    }))
  )

  return {
    id: data.id,
    quote_number: data.quote_number,
    order_number: data.order_number,
    status: data.status as QuoteStatus,
    payment_status: (data.payment_status ?? 'not_paid') as PaymentStatus,
    source: data.source,
    portal_submitted_at: data.portal_submitted_at ?? null,
    kiosk:
      data.source === 'kiosk' && data.kiosk_submitted_at
        ? {
            submitted_at: data.kiosk_submitted_at as string,
            guest_name: (data.kiosk_guest_name as string | null) ?? null,
            guest_phone: (data.kiosk_guest_phone as string | null) ?? null,
            guest_email: (data.kiosk_guest_email as string | null) ?? null,
            consent_at: (data.kiosk_consent_at as string | null) ?? null,
            customer_match: parseKioskCustomerMatch(data.kiosk_customer_match)
          }
        : null,
    preferred_payment_method_id:
      (data.preferred_payment_method_id as string | null) ?? null,
    preferred_payment_method_name:
      (data.preferred_payment_method_name as string | null) ?? null,
    preferred_payment_method_comment:
      (data.preferred_payment_method_comment as string | null) ?? null,
    auto_proforma_status: parseAutoProformaStatus(data.auto_proforma_status),
    auto_proforma_note: (data.auto_proforma_note as string | null) ?? null,
    pricing_mode: data.pricing_mode as PricingMode,
    currency: data.currency,
    total_net: Number(data.total_net),
    total_vat: Number(data.total_vat),
    total_gross: Number(data.total_gross),
    fees_total_net: Number(data.fees_total_net ?? 0),
    fees_total_vat: Number(data.fees_total_vat ?? 0),
    fees_total_gross: Number(data.fees_total_gross ?? 0),
    accessories_total_net: Number(data.accessories_total_net ?? 0),
    accessories_total_vat: Number(data.accessories_total_vat ?? 0),
    accessories_total_gross: Number(data.accessories_total_gross ?? 0),
    final_total_gross: Math.round(
      Number(data.final_total_gross ?? data.total_gross ?? 0)
    ),
    comment: data.comment,
    project_name: (data.project_name as string | null) ?? null,
    created_at: data.created_at,
    updated_at: data.updated_at,
    panel_quantity: panelQuantity,
    total_paid,
    payments,
    payment_events,
    fees,
    accessories,
    production_machine_id: data.production_machine_id ?? null,
    production_date: data.production_date ?? null,
    planned_ready_date:
      (data.planned_ready_date as string | null)?.slice(0, 10) ?? null,
    barcode: data.barcode ?? null,
    ready_notification_sent_at:
      (data.ready_notification_sent_at as string | null) ?? null,
    status_link_first_opened_at: statusLinkFirstOpenedAt,
    cancelled_at: (data.cancelled_at as string | null) ?? null,
    cancelled_by_label:
      (data.cancelled_by_label_snapshot as string | null) ?? null,
    cancel_reason: (data.cancel_reason as string | null) ?? null,
    cancel_note: (data.cancel_note as string | null) ?? null,
    finished_at: (data.finished_at as string | null) ?? null,
    reopened_at: (data.reopened_at as string | null) ?? null,
    reopened_by_label:
      (data.reopened_by_label_snapshot as string | null) ?? null,
    reopen_reason: (data.reopen_reason as string | null) ?? null,
    reopen_note: (data.reopen_note as string | null) ?? null,
    archived_at: (data.archived_at as string | null) ?? null,
    archived_by_label:
      (data.archived_by_label_snapshot as string | null) ?? null,
    production_machine_name: (() => {
      const m = data.production_machines as
        | { name: string }
        | { name: string }[]
        | null
        | undefined
      const one = Array.isArray(m) ? m[0] : m
      return one?.name ?? null
    })(),
    customer: {
      id: customer.id,
      name: customer.name,
      email: customer.email,
      mobile: customer.mobile,
      billing_name:
        (data.billing_name_snapshot as string | null) ??
        customer.billing_name,
      billing_country:
        (data.billing_country_snapshot as string | null) ||
        customer.billing_country ||
        'Magyarország',
      billing_city:
        (data.billing_city_snapshot as string | null) ??
        customer.billing_city,
      billing_postal_code:
        (data.billing_postal_code_snapshot as string | null) ??
        customer.billing_postal_code,
      billing_street:
        (data.billing_street_snapshot as string | null) ??
        customer.billing_street,
      billing_house_number:
        (data.billing_house_number_snapshot as string | null) ??
        customer.billing_house_number,
      billing_tax_number:
        (data.billing_tax_number_snapshot as string | null) ??
        customer.billing_tax_number,
      billing_company_reg_number: customer.billing_company_reg_number
    },
    panels,
    material_lines,
    edge_summary
  }
}
