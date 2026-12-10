import type { SupabaseClient } from '@supabase/supabase-js'

type AccRow = {
  id: string
  name: string
  sku: string
  unit_shortform: string
  price_gross: number
}

type CustRow = {
  id: string
  name: string
  email: string | null
  mobile: string | null
  billing_name: string | null
  billing_country: string | null
  billing_city: string | null
  billing_postal_code: string | null
  billing_street: string | null
  billing_house_number: string | null
  billing_tax_number: string | null
}

function vatSplit(gross: number) {
  const totalGross = Math.round(gross)
  const totalNet = Math.round(totalGross / 1.27)
  return {
    totalNet,
    totalVat: totalGross - totalNet,
    totalGross,
    unitNet: Math.round(totalGross / 1.27)
  }
}

function daysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
}

async function loadAccessory(
  admin: SupabaseClient,
  tenantId: string,
  sku: string
): Promise<AccRow | null> {
  const { data } = await admin
    .from('accessories')
    .select('id, name, sku, price_gross, unit_id')
    .eq('tenant_id', tenantId)
    .eq('sku', sku)
    .is('deleted_at', null)
    .maybeSingle()
  if (!data) return null
  let unitShort = 'db'
  if (data.unit_id) {
    const { data: unit } = await admin
      .from('units')
      .select('shortform')
      .eq('id', data.unit_id)
      .maybeSingle()
    if (unit?.shortform) unitShort = unit.shortform as string
  }
  return {
    id: data.id as string,
    name: data.name as string,
    sku: data.sku as string,
    unit_shortform: unitShort,
    price_gross: Number(data.price_gross ?? 0)
  }
}

async function loadCustomer(
  admin: SupabaseClient,
  tenantId: string,
  name: string
): Promise<CustRow | null> {
  const { data } = await admin
    .from('customers')
    .select(
      'id, name, email, mobile, billing_name, billing_country, billing_city, billing_postal_code, billing_street, billing_house_number, billing_tax_number'
    )
    .eq('tenant_id', tenantId)
    .eq('name', name)
    .is('deleted_at', null)
    .maybeSingle()
  return (data as CustRow | null) ?? null
}

async function insertPaidSale(
  admin: SupabaseClient,
  opts: {
    tenantId: string
    warehouseId: string
    saleNumber: string
    channel: 'pos' | 'manual'
    customer: CustRow | null
    externalRef: string
    at: string
    paymentMethodId: string
    paymentMethodName: string
    lines: Array<{ acc: AccRow; qty: number }>
  }
): Promise<string | null> {
  const prepared = opts.lines.map((l, i) => {
    const lineGross = Math.round(l.acc.price_gross * l.qty)
    const split = vatSplit(lineGross)
    return {
      ...l,
      sort: i,
      unitNet: Math.round(l.acc.price_gross / 1.27),
      ...split
    }
  })
  const totalGross = prepared.reduce((s, l) => s + l.totalGross, 0)
  const totalNet = prepared.reduce((s, l) => s + l.totalNet, 0)
  const totalVat = prepared.reduce((s, l) => s + l.totalVat, 0)

  const { data: sale, error } = await admin
    .from('sales_orders')
    .insert({
      tenant_id: opts.tenantId,
      warehouse_id: opts.warehouseId,
      customer_id: opts.customer?.id ?? null,
      sale_number: opts.saleNumber,
      channel: opts.channel,
      status: 'fulfilled',
      payment_status: 'paid',
      customer_name_snapshot: opts.customer?.name ?? null,
      subtotal_net: totalNet,
      total_vat: totalVat,
      total_gross: totalGross,
      fulfilled_at: opts.at,
      created_at: opts.at,
      updated_at: opts.at,
      external_ref: opts.externalRef
    })
    .select('id')
    .single()

  if (error || !sale) {
    throw new Error(error?.message ?? `Sale seed sikertelen: ${opts.saleNumber}`)
  }

  const { error: itemsErr } = await admin.from('sales_order_items').insert(
    prepared.map((l) => ({
      tenant_id: opts.tenantId,
      sales_order_id: sale.id,
      item_kind: 'product',
      accessory_id: l.acc.id,
      name_snapshot: l.acc.name,
      sku_snapshot: l.acc.sku,
      unit_shortform: l.acc.unit_shortform,
      quantity: l.qty,
      unit_price_net: l.unitNet,
      unit_price_gross: l.acc.price_gross,
      tax_rate_percent: 27,
      total_net: l.totalNet,
      total_vat: l.totalVat,
      total_gross: l.totalGross,
      sort_order: l.sort
    }))
  )
  if (itemsErr) throw new Error(itemsErr.message)

  const { error: payErr } = await admin.from('sales_payments').insert({
    tenant_id: opts.tenantId,
    sales_order_id: sale.id,
    payment_method_id: opts.paymentMethodId,
    payment_method_name: opts.paymentMethodName,
    amount: totalGross,
    status: 'completed',
    paid_at: opts.at
  })
  if (payErr) throw new Error(payErr.message)

  return sale.id as string
}

async function insertQuote(
  admin: SupabaseClient,
  opts: {
    tenantId: string
    warehouseId: string
    quoteNumber: string
    status: 'draft' | 'sent' | 'accepted'
    customer: CustRow
    lines: Array<{ acc: AccRow; qty: number }>
    validUntilDays: number
    createdAt: string
    sentAt?: string
    acceptedAt?: string
    convertedSaleId?: string | null
  }
) {
  const prepared = opts.lines.map((l, i) => {
    const lineGross = Math.round(l.acc.price_gross * l.qty)
    const split = vatSplit(lineGross)
    return {
      ...l,
      sort: i,
      unitNet: Math.round(l.acc.price_gross / 1.27),
      ...split
    }
  })
  const totalGross = prepared.reduce((s, l) => s + l.totalGross, 0)
  const totalNet = prepared.reduce((s, l) => s + l.totalNet, 0)
  const totalVat = prepared.reduce((s, l) => s + l.totalVat, 0)
  const c = opts.customer

  const { data: quote, error } = await admin
    .from('sales_quotes')
    .insert({
      tenant_id: opts.tenantId,
      warehouse_id: opts.warehouseId,
      customer_id: c.id,
      quote_number: opts.quoteNumber,
      status: opts.status,
      customer_name_snapshot: c.name,
      customer_email_snapshot: c.email,
      customer_mobile_snapshot: c.mobile,
      subtotal_net: totalNet,
      total_vat: totalVat,
      total_gross: totalGross,
      valid_until: new Date(
        Date.now() + opts.validUntilDays * 24 * 60 * 60 * 1000
      )
        .toISOString()
        .slice(0, 10),
      note: 'free-seed',
      converted_sale_id: opts.convertedSaleId ?? null,
      sent_at: opts.sentAt ?? null,
      accepted_at: opts.acceptedAt ?? null,
      billing_name_snapshot: c.billing_name ?? c.name,
      billing_country_snapshot: c.billing_country || 'Magyarország',
      billing_city_snapshot: c.billing_city,
      billing_postal_code_snapshot: c.billing_postal_code,
      billing_street_snapshot: c.billing_street,
      billing_house_number_snapshot: c.billing_house_number,
      billing_tax_number_snapshot: c.billing_tax_number,
      created_at: opts.createdAt,
      updated_at: opts.acceptedAt ?? opts.sentAt ?? opts.createdAt
    })
    .select('id')
    .single()

  if (error || !quote) {
    throw new Error(
      error?.message ?? `Quote seed sikertelen: ${opts.quoteNumber}`
    )
  }

  const { error: itemsErr } = await admin.from('sales_quote_items').insert(
    prepared.map((l) => ({
      tenant_id: opts.tenantId,
      sales_quote_id: quote.id,
      item_kind: 'product',
      accessory_id: l.acc.id,
      name_snapshot: l.acc.name,
      sku_snapshot: l.acc.sku,
      unit_shortform: l.acc.unit_shortform,
      quantity: l.qty,
      unit_price_net: l.unitNet,
      unit_price_gross: l.acc.price_gross,
      tax_rate_percent: 27,
      total_net: l.totalNet,
      total_vat: l.totalVat,
      total_gross: l.totalGross,
      sort_order: l.sort
    }))
  )
  if (itemsErr) throw new Error(itemsErr.message)
}

/** Ingyenes demo eladások + árajánlatok (service role). */
export async function seedFreeSalesAndQuotes(
  admin: SupabaseClient,
  tenantId: string
): Promise<void> {
  const { count: saleCnt } = await admin
    .from('sales_orders')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .like('sale_number', 'E-SEED-%')

  const { count: quoteCnt } = await admin
    .from('sales_quotes')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .like('quote_number', 'A-SEED-%')

  if ((saleCnt ?? 0) > 0 || (quoteCnt ?? 0) > 0) return

  const { data: wh } = await admin
    .from('warehouses')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .is('deleted_at', null)
    .order('is_default', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!wh) return

  const { data: cash } = await admin
    .from('payment_methods')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('kind', 'cash')
    .is('deleted_at', null)
    .maybeSingle()
  if (!cash) return

  const { data: card } = await admin
    .from('payment_methods')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('kind', 'card')
    .is('deleted_at', null)
    .maybeSingle()

  const cardId = (card?.id as string | undefined) ?? (cash.id as string)
  const cardName = card?.id ? 'Bankkártya' : 'Készpénz'

  const [
    vzLed,
    zsPolc,
    csM4,
    moMer,
    csHex,
    ht30,
    vzPant,
    tkEl,
    pmLk,
    ddSin,
    kovacs,
    nagy,
    asztalos,
    butor,
    szabo,
    fiok
  ] = await Promise.all([
    loadAccessory(admin, tenantId, 'VZ-LED-01'),
    loadAccessory(admin, tenantId, 'ZS-POLC-02'),
    loadAccessory(admin, tenantId, 'CS-M4-11'),
    loadAccessory(admin, tenantId, 'MO-MER-05'),
    loadAccessory(admin, tenantId, 'CS-HEX-04'),
    loadAccessory(admin, tenantId, 'HT-30-03'),
    loadAccessory(admin, tenantId, 'VZ-PANT-09'),
    loadAccessory(admin, tenantId, 'TK-EL-06'),
    loadAccessory(admin, tenantId, 'PM-LK-08'),
    loadAccessory(admin, tenantId, 'DD-SIN-10'),
    loadCustomer(admin, tenantId, 'Kovács Éva'),
    loadCustomer(admin, tenantId, 'Nagy Péter'),
    loadCustomer(admin, tenantId, 'Asztalos Műhely Bt.'),
    loadCustomer(admin, tenantId, 'Bútorvarázs Kft.'),
    loadCustomer(admin, tenantId, 'Szabó Kata'),
    loadCustomer(admin, tenantId, 'Fiókkirály Bt.')
  ])

  if (vzLed && kovacs) {
    await insertPaidSale(admin, {
      tenantId,
      warehouseId: wh.id as string,
      saleNumber: 'E-SEED-001',
      channel: 'pos',
      customer: kovacs,
      externalRef: 'free-seed:sale:1',
      at: daysAgo(2),
      paymentMethodId: cash.id as string,
      paymentMethodName: 'Készpénz',
      lines: [{ acc: vzLed, qty: 1 }]
    })
  }

  if (zsPolc && csM4) {
    await insertPaidSale(admin, {
      tenantId,
      warehouseId: wh.id as string,
      saleNumber: 'E-SEED-002',
      channel: 'pos',
      customer: null,
      externalRef: 'free-seed:sale:2',
      at: daysAgo(1),
      paymentMethodId: cardId,
      paymentMethodName: cardName,
      lines: [
        { acc: zsPolc, qty: 1 },
        { acc: csM4, qty: 2 }
      ]
    })
  }

  if (moMer && nagy) {
    await insertPaidSale(admin, {
      tenantId,
      warehouseId: wh.id as string,
      saleNumber: 'E-SEED-003',
      channel: 'pos',
      customer: nagy,
      externalRef: 'free-seed:sale:3',
      at: daysAgo(0),
      paymentMethodId: cash.id as string,
      paymentMethodName: 'Készpénz',
      lines: [{ acc: moMer, qty: 1 }]
    })
  }

  if (csHex && ht30 && asztalos) {
    await insertPaidSale(admin, {
      tenantId,
      warehouseId: wh.id as string,
      saleNumber: 'E-SEED-004',
      channel: 'manual',
      customer: asztalos,
      externalRef: 'free-seed:sale:4',
      at: daysAgo(5),
      paymentMethodId: cash.id as string,
      paymentMethodName: 'Készpénz',
      lines: [
        { acc: csHex, qty: 1 },
        { acc: ht30, qty: 1 }
      ]
    })
  }

  let convertedSaleId: string | null = null
  if (vzPant && butor) {
    convertedSaleId = await insertPaidSale(admin, {
      tenantId,
      warehouseId: wh.id as string,
      saleNumber: 'E-SEED-005',
      channel: 'manual',
      customer: butor,
      externalRef: 'free-seed:sale:5',
      at: daysAgo(3),
      paymentMethodId: cardId,
      paymentMethodName: cardName,
      lines: [{ acc: vzPant, qty: 1 }]
    })
  }

  if (szabo && tkEl && pmLk) {
    await insertQuote(admin, {
      tenantId,
      warehouseId: wh.id as string,
      quoteNumber: 'A-SEED-001',
      status: 'draft',
      customer: szabo,
      lines: [
        { acc: tkEl, qty: 1 },
        { acc: pmLk, qty: 1 }
      ],
      validUntilDays: 14,
      createdAt: daysAgo(1)
    })
  }

  if (fiok && ddSin) {
    await insertQuote(admin, {
      tenantId,
      warehouseId: wh.id as string,
      quoteNumber: 'A-SEED-002',
      status: 'sent',
      customer: fiok,
      lines: [{ acc: ddSin, qty: 2 }],
      validUntilDays: 10,
      createdAt: daysAgo(3),
      sentAt: daysAgo(2)
    })
  }

  if (butor && vzPant) {
    await insertQuote(admin, {
      tenantId,
      warehouseId: wh.id as string,
      quoteNumber: 'A-SEED-003',
      status: 'accepted',
      customer: butor,
      lines: [{ acc: vzPant, qty: 1 }],
      validUntilDays: 7,
      createdAt: daysAgo(5),
      sentAt: daysAgo(4),
      acceptedAt: daysAgo(3),
      convertedSaleId
    })
  }
}
