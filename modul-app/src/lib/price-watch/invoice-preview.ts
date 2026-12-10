import type { SupabaseClient } from '@supabase/supabase-js'

import { getTenantCompany } from '@/lib/company/queries'
import { vatFromNet } from '@/lib/money/vat-split'

/** Feltételezett ÁFA, ha a tételen nincs kulcs (NAV cache nettó-only). */
const ASSUMED_VAT_PERCENT = 27

export type InvoicePreviewParty = {
  name: string | null
  taxNumber: string | null
  euVatNumber: string | null
  addressLines: string[]
  bankAccount: string | null
}

export type InvoicePreviewLine = {
  lineIndex: number
  description: string | null
  qty: number | null
  unit: string | null
  unitPriceNet: number | null
  lineNet: number | null
  vatPercent: number | null
  lineVat: number | null
  lineGross: number | null
  productCode: string | null
  /** Soft anyag / keresés alapján kiemelt. */
  highlighted: boolean
}

export type InvoicePreviewHeader = {
  invoiceNumber: string
  batchIndex: string
  issueDate: string | null
  deliveryDate: string | null
  paymentDate: string | null
  currency: string
  paymentMethod: string | null
  originalInvoiceNumber: string | null
  invoiceOperation: string | null
}

export type InvoicePreviewTotals = {
  net: number | null
  vat: number | null
  gross: number | null
  /** true = digest összegek; false = tételekből számolt. */
  fromDigest: boolean
  vatAssumed: boolean
}

export type InboundInvoicePreview = {
  header: InvoicePreviewHeader
  seller: InvoicePreviewParty
  buyer: InvoicePreviewParty
  lines: InvoicePreviewLine[]
  totals: InvoicePreviewTotals
  warnings: string[]
}

function fmtStreet(
  street: string | null | undefined,
  house: string | null | undefined
): string | null {
  const s = [street?.trim(), house?.trim()].filter(Boolean).join(' ')
  return s || null
}

function partyAddressLines(opts: {
  postalCode?: string | null
  city?: string | null
  street?: string | null
  houseNumber?: string | null
  country?: string | null
}): string[] {
  const lines: string[] = []
  const street = fmtStreet(opts.street, opts.houseNumber)
  const cityLine = [opts.postalCode?.trim(), opts.city?.trim()]
    .filter(Boolean)
    .join(' ')
  if (cityLine && street) lines.push(`${cityLine}, ${street}`)
  else if (cityLine) lines.push(cityLine)
  else if (street) lines.push(street)
  const country = opts.country?.trim()
  if (country && country !== 'Magyarország' && country !== 'HU') {
    lines.push(country)
  }
  return lines
}

function highlightLine(
  description: string | null,
  hints: string[]
): boolean {
  if (!description || !hints.length) return false
  const hay = description.toLocaleLowerCase('hu')
  for (const h of hints) {
    const t = h.trim().toLocaleLowerCase('hu')
    if (t.length < 3) continue
    if (hay.includes(t)) return true
    // első szó / dekor tipp
    const first = t.split(/\s+/)[0]
    if (first && first.length >= 4 && hay.includes(first)) return true
  }
  return false
}

/**
 * Bejövő számla előnézet: digest + price_watch_lines + eladó/vevő törzs.
 * Nem hivatalos PDF — NAV cache alapú számlakép.
 */
export async function getInboundInvoicePreview(
  supabase: SupabaseClient,
  tenantId: string,
  opts: {
    invoiceNumber: string
    supplierId?: string | null
    highlightHints?: string[]
  }
): Promise<InboundInvoicePreview | null> {
  const invoiceNumber = String(opts.invoiceNumber ?? '').trim()
  if (!invoiceNumber) return null

  const hints = (opts.highlightHints ?? []).filter(Boolean)
  const warnings: string[] = []

  const { data: digests, error: digErr } = await supabase
    .from('nav_inbound_digests')
    .select(
      'invoice_number, batch_index, invoice_operation, invoice_issue_date, invoice_delivery_date, invoice_net_amount_huf, invoice_vat_amount_huf, supplier_tax_number, supplier_name, original_invoice_number, currency, payment_date'
    )
    .eq('tenant_id', tenantId)
    .eq('invoice_number', invoiceNumber)
  if (digErr) throw new Error(digErr.message)

  const digList = digests ?? []
  const dig = digList[0] ?? null

  let linesQy = supabase
    .from('price_watch_lines')
    .select(
      'line_index, description, qty, uom_raw, unit_price_huf, line_net_huf, product_code, supplier_id, batch_index, invoice_date'
    )
    .eq('tenant_id', tenantId)
    .eq('invoice_number', invoiceNumber)
    .order('line_index', { ascending: true })

  if (opts.supplierId) {
    linesQy = linesQy.eq('supplier_id', opts.supplierId)
  }

  const { data: rawLines, error: lineErr } = await linesQy
  if (lineErr) throw new Error(lineErr.message)

  const lineRows = rawLines ?? []
  if (!dig && lineRows.length === 0) return null

  const supplierId =
    opts.supplierId ||
    (lineRows[0]?.supplier_id as string | null | undefined) ||
    null

  let sellerName = (dig?.supplier_name as string | null) ?? null
  let sellerTax = (dig?.supplier_tax_number as string | null) ?? null
  let sellerEu: string | null = null
  let sellerBank: string | null = null
  let sellerAddress: string[] = []

  if (supplierId) {
    const { data: sup } = await supabase
      .from('suppliers')
      .select('name, tax_number, eu_vat_number, iban')
      .eq('tenant_id', tenantId)
      .eq('id', supplierId)
      .maybeSingle()
    if (sup) {
      sellerName = sellerName || (sup.name as string)
      sellerTax = sellerTax || (sup.tax_number as string | null)
      sellerEu = (sup.eu_vat_number as string | null) ?? null
      sellerBank = (sup.iban as string | null) ?? null
    }
    const { data: addrs } = await supabase
      .from('supplier_addresses')
      .select(
        'postal_code, city, street, house_number, country, is_default, address_type'
      )
      .eq('tenant_id', tenantId)
      .eq('supplier_id', supplierId)
      .order('is_default', { ascending: false })
      .limit(8)
    const billing =
      (addrs ?? []).find((a) => a.address_type === 'billing') ??
      (addrs ?? []).find((a) => a.is_default) ??
      (addrs ?? [])[0]
    if (billing) {
      sellerAddress = partyAddressLines({
        postalCode: billing.postal_code as string | null,
        city: billing.city as string | null,
        street: billing.street as string | null,
        houseNumber: billing.house_number as string | null,
        country: billing.country as string | null
      })
    }
  }

  const company = await getTenantCompany(supabase, tenantId)
  const buyer: InvoicePreviewParty = {
    name: company?.name ?? null,
    taxNumber: company?.tax_number ?? null,
    euVatNumber: company?.vat_id ?? null,
    addressLines: company
      ? partyAddressLines({
          postalCode: company.postal_code,
          city: company.city,
          street: company.address,
          houseNumber: null,
          country: company.country
        })
      : [],
    bankAccount: null
  }

  const digestNet =
    dig?.invoice_net_amount_huf != null
      ? Number(dig.invoice_net_amount_huf)
      : null
  const digestVat =
    dig?.invoice_vat_amount_huf != null
      ? Number(dig.invoice_vat_amount_huf)
      : null

  let linesNetSum = 0
  let hasAnyLineNet = false
  const lines: InvoicePreviewLine[] = lineRows.map((r) => {
    const lineNet =
      r.line_net_huf != null && Number.isFinite(Number(r.line_net_huf))
        ? Number(r.line_net_huf)
        : null
    if (lineNet != null) {
      hasAnyLineNet = true
      linesNetSum += lineNet
    }
    const vatPercent = ASSUMED_VAT_PERCENT
    const lineVat = lineNet != null ? vatFromNet(lineNet, vatPercent) : null
    const lineGross =
      lineNet != null && lineVat != null ? lineNet + lineVat : null
    return {
      lineIndex: Number(r.line_index) || 0,
      description: (r.description as string | null) ?? null,
      qty:
        r.qty != null && Number.isFinite(Number(r.qty))
          ? Number(r.qty)
          : null,
      unit: (r.uom_raw as string | null) ?? null,
      unitPriceNet:
        r.unit_price_huf != null && Number.isFinite(Number(r.unit_price_huf))
          ? Number(r.unit_price_huf)
          : null,
      lineNet,
      vatPercent,
      lineVat,
      lineGross,
      productCode: (r.product_code as string | null) ?? null,
      highlighted: highlightLine(
        (r.description as string | null) ?? null,
        hints
      )
    }
  })

  const vatAssumed = lines.length > 0
  if (vatAssumed) {
    warnings.push(
      `A tétel ÁFA-ját ${ASSUMED_VAT_PERCENT}%-kal számoltuk (a számlán csak nettó van).`
    )
  }
  if (!dig) {
    warnings.push('A számla fejléce hiányos; a tételek alapján mutatjuk.')
  }
  if (lines.length === 0) {
    warnings.push('Ehhez a számlához még nincsenek betöltött tételek.')
  }

  let totals: InvoicePreviewTotals
  if (digestNet != null || digestVat != null) {
    const net = digestNet
    const vat = digestVat
    const gross =
      net != null && vat != null
        ? Math.round((net + vat) * 100) / 100
        : null
    totals = { net, vat, gross, fromDigest: true, vatAssumed }
    if (
      hasAnyLineNet &&
      digestNet != null &&
      Math.abs(linesNetSum - digestNet) > 1
    ) {
      warnings.push(
        `A tételek összege (${Math.round(linesNetSum).toLocaleString('hu-HU')} Ft) eltér a számla összegétől.`
      )
    }
  } else if (hasAnyLineNet) {
    const net = Math.round(linesNetSum * 100) / 100
    const vat = vatFromNet(net, ASSUMED_VAT_PERCENT)
    totals = {
      net,
      vat,
      gross: net + vat,
      fromDigest: false,
      vatAssumed: true
    }
  } else {
    totals = {
      net: null,
      vat: null,
      gross: null,
      fromDigest: false,
      vatAssumed: false
    }
  }

  const issueDate =
    (dig?.invoice_issue_date as string | null) ??
    (lineRows[0]?.invoice_date as string | null) ??
    null

  return {
    header: {
      invoiceNumber,
      batchIndex: String(dig?.batch_index ?? lineRows[0]?.batch_index ?? ''),
      issueDate,
      deliveryDate: (dig?.invoice_delivery_date as string | null) ?? null,
      paymentDate: (dig?.payment_date as string | null) ?? null,
      currency: String(dig?.currency ?? 'HUF'),
      paymentMethod: null,
      originalInvoiceNumber:
        (dig?.original_invoice_number as string | null) ?? null,
      invoiceOperation: (dig?.invoice_operation as string | null) ?? null
    },
    seller: {
      name: sellerName,
      taxNumber: sellerTax,
      euVatNumber: sellerEu,
      addressLines: sellerAddress,
      bankAccount: sellerBank
    },
    buyer,
    lines,
    totals,
    warnings
  }
}
