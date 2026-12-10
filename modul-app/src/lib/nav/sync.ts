import type { SupabaseClient } from '@supabase/supabase-js'

import { runPriceWatch } from '@/lib/price-watch/sync'
import { PRICE_WATCH_MAX_INVOICES } from '@/lib/price-watch/types'
import {
  chunkDateRanges,
  queryInboundDigests,
  queryOutboundDigests,
  queryOutboundInvoiceExtras
} from '@/lib/nav/osa-client'
import {
  downloadCashRegisterFiles,
  queryCashRegisterStatus
} from '@/lib/nav/opg-client'
import {
  credentialsFromSettings,
  getNavSettings,
  setNavSyncMeta
} from '@/lib/nav/settings'
import type { NavCredentials, TenantNavSettings } from '@/lib/nav/types'

export type DigestChunkReport = {
  from: string
  to: string
  count: number
}

export type SyncResult = {
  ok: boolean
  outboundUpserted: number
  inboundUpserted: number
  opgFiles: number
  opgReceipts: number
  message?: string
  /** OSA backfill: chunkonkénti digest darabszám (üres is). */
  digestChunks?: DigestChunkReport[]
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

function isoDaysAgo(days: number): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() - days)
  return d.toISOString().slice(0, 10)
}

/** NAV: max 35 nap / digest hívás. */
const DIGEST_CHUNK_DAYS = 35

async function upsertOutboundDigests(
  supabase: SupabaseClient,
  tenantId: string,
  creds: NavCredentials,
  from: string,
  to: string
): Promise<{ upserted: number; chunks: DigestChunkReport[] }> {
  let upserted = 0
  const chunks: DigestChunkReport[] = []

  for (const range of chunkDateRanges(from, to, DIGEST_CHUNK_DAYS)) {
    const digests = await queryOutboundDigests(creds, range.from, range.to)
    chunks.push({ from: range.from, to: range.to, count: digests.length })
    console.info(
      `[nav-osa] digest ${range.from}→${range.to}: ${digests.length} db`
    )

    if (digests.length === 0) continue

    const rows = digests.map((d) => ({
      tenant_id: tenantId,
      invoice_number: d.invoiceNumber,
      batch_index: d.batchIndex || '',
      invoice_operation: d.invoiceOperation,
      invoice_category: d.invoiceCategory,
      invoice_issue_date: d.invoiceIssueDate,
      invoice_delivery_date: d.invoiceDeliveryDate,
      invoice_net_amount_huf: d.invoiceNetAmountHuf,
      invoice_vat_amount_huf: d.invoiceVatAmountHuf,
      customer_tax_number: d.customerTaxNumber,
      original_invoice_number: d.originalInvoiceNumber,
      currency: d.currency,
      synced_at: new Date().toISOString()
    }))

    for (let i = 0; i < rows.length; i += 100) {
      const slice = rows.slice(i, i + 100)
      const { error } = await supabase.from('nav_outbound_digests').upsert(slice, {
        onConflict: 'tenant_id,invoice_number,batch_index'
      })
      if (error) throw new Error(`Kimenő digest mentés: ${error.message}`)
      upserted += slice.length
    }

    // NAV REQUEST_TOO_FAST elkerülése chunkok között
    await new Promise((r) => setTimeout(r, 250))
  }
  return { upserted, chunks }
}

/**
 * Hiányzó payment_method pótlása queryInvoiceData XML-ből (Forgalom KP/kártya).
 */
export async function enrichOutboundPaymentMethods(
  supabase: SupabaseClient,
  tenantId: string,
  creds: NavCredentials,
  opts?: { from?: string; to?: string; limit?: number }
): Promise<{ updated: number; failed: number }> {
  const limit = Math.min(120, Math.max(1, opts?.limit ?? 80))
  let q = supabase
    .from('nav_outbound_digests')
    .select('id, invoice_number, batch_index, payment_method')
    .eq('tenant_id', tenantId)
    .is('payment_method', null)
    .order('invoice_issue_date', { ascending: false })
    .limit(limit)
  if (opts?.from) q = q.gte('invoice_issue_date', opts.from)
  if (opts?.to) q = q.lte('invoice_issue_date', opts.to)
  const { data, error } = await q
  if (error) {
    console.warn('[nav-osa] payment_method select', error.message)
    return { updated: 0, failed: 0 }
  }
  const rows = (data ?? []) as Array<{
    id: string
    invoice_number: string
    batch_index: string | null
    payment_method: string | null
  }>

  let updated = 0
  let failed = 0
  const now = new Date().toISOString()

  for (const row of rows) {
    try {
      const extras = await queryOutboundInvoiceExtras(creds, {
        invoiceNumber: String(row.invoice_number),
        batchIndex: row.batch_index ? String(row.batch_index) : undefined
      })
      if (!extras) {
        failed += 1
        await new Promise((r) => setTimeout(r, 200))
        continue
      }
      const patch: Record<string, unknown> = {
        payment_method_synced_at: now
      }
      if (extras.paymentMethod) {
        patch.payment_method = extras.paymentMethod
      }

      const { error: upErr } = await supabase
        .from('nav_outbound_digests')
        .update(patch)
        .eq('id', row.id)
      if (upErr) failed += 1
      else updated += 1
    } catch (err) {
      failed += 1
      console.warn(
        '[nav-osa] payment_method enrich',
        row.invoice_number,
        err instanceof Error ? err.message : err
      )
    }
    await new Promise((r) => setTimeout(r, 200))
  }

  if (updated || failed) {
    console.info(
      `[nav-osa] invoice extras enrich updated=${updated} failed=${failed}`
    )
  }
  return { updated, failed }
}

async function upsertInboundDigests(
  supabase: SupabaseClient,
  tenantId: string,
  creds: NavCredentials,
  from: string,
  to: string
): Promise<{ upserted: number; chunks: DigestChunkReport[] }> {
  let upserted = 0
  const chunks: DigestChunkReport[] = []

  for (const range of chunkDateRanges(from, to, DIGEST_CHUNK_DAYS)) {
    const digests = await queryInboundDigests(creds, range.from, range.to)
    chunks.push({ from: range.from, to: range.to, count: digests.length })
    console.info(
      `[nav-osa] inbound ${range.from}→${range.to}: ${digests.length} db`
    )

    if (digests.length === 0) continue

    const rows = digests.map((d) => ({
      tenant_id: tenantId,
      invoice_number: d.invoiceNumber,
      batch_index: d.batchIndex || '',
      invoice_operation: d.invoiceOperation,
      invoice_category: d.invoiceCategory,
      invoice_issue_date: d.invoiceIssueDate,
      invoice_delivery_date: d.invoiceDeliveryDate,
      invoice_net_amount_huf: d.invoiceNetAmountHuf,
      invoice_vat_amount_huf: d.invoiceVatAmountHuf,
      supplier_tax_number: d.supplierTaxNumber,
      supplier_name: d.supplierName,
      original_invoice_number: d.originalInvoiceNumber,
      currency: d.currency,
      payment_date: d.paymentDate,
      synced_at: new Date().toISOString()
    }))

    for (let i = 0; i < rows.length; i += 100) {
      const slice = rows.slice(i, i + 100)
      const { error } = await supabase.from('nav_inbound_digests').upsert(slice, {
        onConflict: 'tenant_id,invoice_number,batch_index'
      })
      if (error) throw new Error(`Bejövő digest mentés: ${error.message}`)
      upserted += slice.length
    }

    await new Promise((r) => setTimeout(r, 250))
  }
  return { upserted, chunks }
}

async function syncOpg(
  supabase: SupabaseClient,
  tenantId: string,
  creds: NavCredentials
): Promise<{ files: number; receipts: number }> {
  const registers = await queryCashRegisterStatus(creds)
  let files = 0
  let receipts = 0

  for (const reg of registers) {
    if (
      !Number.isFinite(reg.minAvailableFileNumber) ||
      !Number.isFinite(reg.maxAvailableFileNumber) ||
      reg.maxAvailableFileNumber < reg.minAvailableFileNumber
    ) {
      continue
    }

    const { data: existing } = await supabase
      .from('nav_opg_files')
      .select('file_number, content_sha')
      .eq('tenant_id', tenantId)
      .eq('cash_register_id', reg.apNumber)

    const haveSha = new Map(
      (existing ?? []).map((r) => [
        r.file_number as number,
        (r.content_sha as string | null) ?? null
      ])
    )
    /** Mai / legfrissebb állomány napközben bővülhet — mindig újra kérjük. */
    const latestFileNumber = reg.maxAvailableFileNumber

    for (
      let n = reg.minAvailableFileNumber;
      n <= reg.maxAvailableFileNumber;
      n += 1
    ) {
      const isLatest = n === latestFileNumber
      if (!isLatest && haveSha.has(n)) continue
      const end = Math.min(n, reg.maxAvailableFileNumber)
      const downloaded = await downloadCashRegisterFiles(
        creds,
        reg.apNumber,
        n,
        end
      )
      for (const file of downloaded) {
        const prevSha = haveSha.get(file.fileNumber) ?? null
        const unchanged = prevSha != null && prevSha === file.sha

        const { error: fileErr } = await supabase.from('nav_opg_files').upsert(
          {
            tenant_id: tenantId,
            cash_register_id: reg.apNumber,
            file_number: file.fileNumber,
            fetched_at: new Date().toISOString(),
            content_sha: file.sha
          },
          { onConflict: 'tenant_id,cash_register_id,file_number' }
        )
        if (fileErr) throw new Error(`OPG fájl mentés: ${fileErr.message}`)
        files += 1
        haveSha.set(file.fileNumber, file.sha)

        if (unchanged || file.receipts.length === 0) continue
        const receiptRows = file.receipts.map((r) => ({
          tenant_id: tenantId,
          cash_register_id: r.cashRegisterId,
          file_number: r.fileNumber,
          receipt_no: r.receiptNo,
          dts: r.dts,
          sum_gross: r.sumGross,
          pay_cash: r.payCash,
          pay_card: r.payCard,
          cnc: r.cnc || '0'
        }))
        for (let i = 0; i < receiptRows.length; i += 100) {
          const slice = receiptRows.slice(i, i + 100)
          const { error: recErr } = await supabase
            .from('nav_opg_receipts')
            .upsert(slice, {
              onConflict: 'tenant_id,cash_register_id,receipt_no,dts'
            })
          if (recErr) throw new Error(`OPG nyugta mentés: ${recErr.message}`)
          receipts += slice.length
        }
      }
      await new Promise((r) => setTimeout(r, 150))
    }
  }

  return { files, receipts }
}

/**
 * Napi / manuális sync: kimenő + bejövő digest rövid ablak + OPG.
 * Historikus: `backfillOutboundYear` / `backfillInboundYear`.
 */
export async function syncTenantNav(
  supabase: SupabaseClient,
  tenantId: string,
  opts?: {
    daysBack?: number
    settings?: TenantNavSettings | null
    /** Ár figyelő futásnapló: reggeli időzített vagy kézi. */
    source?: 'cron' | 'manual'
  }
): Promise<SyncResult> {
  const settings = opts?.settings ?? (await getNavSettings(supabase, tenantId))
  if (!settings) {
    return {
      ok: false,
      outboundUpserted: 0,
      inboundUpserted: 0,
      opgFiles: 0,
      opgReceipts: 0,
      message: 'Nincs NAV beállítás.'
    }
  }

  const creds = credentialsFromSettings(settings)
  if (!creds) {
    return {
      ok: false,
      outboundUpserted: 0,
      inboundUpserted: 0,
      opgFiles: 0,
      opgReceipts: 0,
      message: 'Hiányos NAV adat (login, jelszó, aláírókulcs, adószám).'
    }
  }

  const daysBack = opts?.daysBack ?? 14
  let outboundUpserted = 0
  let inboundUpserted = 0
  let opgFiles = 0
  let opgReceipts = 0
  const errors: string[] = []
  const from = isoDaysAgo(daysBack)
  const to = todayIso()

  if (settings.osa_enabled) {
    try {
      const out = await upsertOutboundDigests(
        supabase,
        tenantId,
        creds,
        from,
        to
      )
      outboundUpserted = out.upserted
      let enrichUpdated = 0
      let enrichFailed = 0
      for (let round = 0; round < 2; round++) {
        const pay = await enrichOutboundPaymentMethods(
          supabase,
          tenantId,
          creds,
          { from, to, limit: 100 }
        )
        enrichUpdated += pay.updated
        enrichFailed += pay.failed
        if (pay.updated < 100) break
      }
      if (enrichFailed > 0 && enrichUpdated === 0) {
        errors.push(
          `Számla XML részletezés: ${enrichFailed} sikertelen.`
        )
      } else if (enrichUpdated > 0) {
        console.info(
          `[nav-osa] invoice extras total updated=${enrichUpdated} failed=${enrichFailed}`
        )
      }
      const inn = await upsertInboundDigests(
        supabase,
        tenantId,
        creds,
        from,
        to
      )
      inboundUpserted = inn.upserted
      const pw = await runPriceWatch(supabase, tenantId, creds, {
        source: opts?.source ?? 'manual',
        daysBack,
        maxInvoices: PRICE_WATCH_MAX_INVOICES
      })
      if (pw.lines > 0) {
        console.info(
          `[price-watch] invoices=${pw.invoices} lines=${pw.lines} pending=${pw.newPending} unknown=${pw.newUnknown} suspect=${pw.newSuspect}`
        )
      }
      if (!pw.ok && pw.error) {
        console.warn('[price-watch]', pw.error)
        errors.push(pw.error)
      }
      await setNavSyncMeta(supabase, tenantId, {
        last_osa_sync_at: new Date().toISOString(),
        last_error: errors.length ? errors.join(' · ') : null,
        last_error_at: errors.length ? new Date().toISOString() : null
      })
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Számla szinkron hiba.'
      errors.push(message)
      await setNavSyncMeta(supabase, tenantId, {
        last_error: message,
        last_error_at: new Date().toISOString()
      })
    }
  }

  if (settings.opg_enabled) {
    try {
      const r = await syncOpg(supabase, tenantId, creds)
      opgFiles = r.files
      opgReceipts = r.receipts
      await setNavSyncMeta(supabase, tenantId, {
        last_opg_sync_at: new Date().toISOString(),
        last_error: errors.length ? errors.join(' · ') : null,
        last_error_at: errors.length ? new Date().toISOString() : null
      })
    } catch (err) {
      let message =
        err instanceof Error ? err.message : 'Pénztárgép napló szinkron hiba.'
      if (/FORBIDDEN|Jogosultság/i.test(message)) {
        message =
          'Nincs OPG jog. Az Online Számlában a technikai usernél pipáld be: „OPG napló lekérdezés”.'
      }
      errors.push(message)
      await setNavSyncMeta(supabase, tenantId, {
        last_error: errors.join(' · '),
        last_error_at: new Date().toISOString()
      })
    }
  }

  if (
    errors.length &&
    outboundUpserted === 0 &&
    inboundUpserted === 0 &&
    opgFiles === 0
  ) {
    return {
      ok: false,
      outboundUpserted,
      inboundUpserted,
      opgFiles,
      opgReceipts,
      message: errors.join(' · ')
    }
  }

  return {
    ok: true,
    outboundUpserted,
    inboundUpserted,
    opgFiles,
    opgReceipts,
    message: errors.length ? errors.join(' · ') : undefined
  }
}

/** Kimenő számla digest vissza a megadott év elejétől máig (35 napos chunk). */
export async function backfillOutboundYear(
  supabase: SupabaseClient,
  tenantId: string,
  year: number
): Promise<SyncResult> {
  const settings = await getNavSettings(supabase, tenantId)
  if (!settings) {
    return {
      ok: false,
      outboundUpserted: 0,
      inboundUpserted: 0,
      opgFiles: 0,
      opgReceipts: 0,
      message: 'Nincs NAV beállítás.'
    }
  }
  const creds = credentialsFromSettings(settings)
  if (!creds) {
    return {
      ok: false,
      outboundUpserted: 0,
      inboundUpserted: 0,
      opgFiles: 0,
      opgReceipts: 0,
      message: 'Hiányos NAV adat.'
    }
  }
  if (!settings.osa_enabled) {
    return {
      ok: false,
      outboundUpserted: 0,
      inboundUpserted: 0,
      opgFiles: 0,
      opgReceipts: 0,
      message: 'Az Online számla lekérdezés ki van kapcsolva.'
    }
  }

  const from = `${year}-01-01`
  const to = todayIso()
  try {
    const { upserted, chunks } = await upsertOutboundDigests(
      supabase,
      tenantId,
      creds,
      from,
      to
    )
    // Egy kör XML enrich a backlogból — a többi „Frissítés most”-tal fogy (nem bővíti az éves digest ablakot).
    const enrich = await enrichOutboundPaymentMethods(
      supabase,
      tenantId,
      creds,
      { limit: 100 }
    )
    await setNavSyncMeta(supabase, tenantId, {
      last_osa_sync_at: new Date().toISOString(),
      last_error: null,
      last_error_at: null
    })

    const withData = chunks.filter((c) => c.count > 0)
    const empty = chunks.filter((c) => c.count === 0)

    console.info(
      `[nav-osa] outbound backfill ${year}: ${upserted} upsert, ${withData.length}/${chunks.length} chunk adatos`,
      { withData, empty, enrich }
    )

    const lines = [
      `${year}: ${upserted} kimenő számla mentve (${from} → ${to}).`,
      `Chunk: ${withData.length}/${chunks.length} adatos (csak OSA számla — OPG nyugta max ~14 nap).`,
      withData.length
        ? `Adatos: ${withData.map((c) => `${c.from}→${c.to} (${c.count})`).join('; ')}`
        : 'Adatos: —',
      empty.length
        ? `Üres (NAV 0 digest): ${empty.map((c) => `${c.from}→${c.to}`).join('; ')}`
        : 'Üres chunk: nincs.',
      enrich.updated
        ? `XML részletezés (előleg/fizetés): ${enrich.updated} számla.`
        : null
    ].filter(Boolean) as string[]

    return {
      ok: true,
      outboundUpserted: upserted,
      inboundUpserted: 0,
      opgFiles: 0,
      opgReceipts: 0,
      digestChunks: chunks,
      message: lines.join('\n')
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Éves számla backfill sikertelen.'
    console.error(`[nav-osa] outbound backfill ${year} failed:`, message)
    await setNavSyncMeta(supabase, tenantId, {
      last_error: message,
      last_error_at: new Date().toISOString()
    })
    return {
      ok: false,
      outboundUpserted: 0,
      inboundUpserted: 0,
      opgFiles: 0,
      opgReceipts: 0,
      message
    }
  }
}

/** Bejövő számla digest az év elejétől máig (riport). */
export async function backfillInboundYear(
  supabase: SupabaseClient,
  tenantId: string,
  year: number
): Promise<SyncResult> {
  const settings = await getNavSettings(supabase, tenantId)
  if (!settings) {
    return {
      ok: false,
      outboundUpserted: 0,
      inboundUpserted: 0,
      opgFiles: 0,
      opgReceipts: 0,
      message: 'Nincs NAV beállítás.'
    }
  }
  const creds = credentialsFromSettings(settings)
  if (!creds) {
    return {
      ok: false,
      outboundUpserted: 0,
      inboundUpserted: 0,
      opgFiles: 0,
      opgReceipts: 0,
      message: 'Hiányos NAV adat.'
    }
  }
  if (!settings.osa_enabled) {
    return {
      ok: false,
      outboundUpserted: 0,
      inboundUpserted: 0,
      opgFiles: 0,
      opgReceipts: 0,
      message: 'Az Online számla lekérdezés ki van kapcsolva.'
    }
  }

  const from = `${year}-01-01`
  const to = todayIso()
  try {
    const { upserted, chunks } = await upsertInboundDigests(
      supabase,
      tenantId,
      creds,
      from,
      to
    )
    await setNavSyncMeta(supabase, tenantId, {
      last_osa_sync_at: new Date().toISOString(),
      last_error: null,
      last_error_at: null
    })

    const withData = chunks.filter((c) => c.count > 0)
    const empty = chunks.filter((c) => c.count === 0)

    console.info(
      `[nav-osa] inbound backfill ${year}: ${upserted} upsert, ${withData.length}/${chunks.length} chunk adatos`,
      { withData, empty }
    )

    const lines = [
      `${year}: ${upserted} bejövő számla mentve (${from} → ${to}).`,
      `Chunk: ${withData.length}/${chunks.length} adatos (csak riport — nincs AP művelet).`,
      withData.length
        ? `Adatos: ${withData.map((c) => `${c.from}→${c.to} (${c.count})`).join('; ')}`
        : 'Adatos: —',
      empty.length
        ? `Üres (NAV 0 digest): ${empty.map((c) => `${c.from}→${c.to}`).join('; ')}`
        : 'Üres chunk: nincs.'
    ]

    return {
      ok: true,
      outboundUpserted: 0,
      inboundUpserted: upserted,
      opgFiles: 0,
      opgReceipts: 0,
      digestChunks: chunks,
      message: lines.join('\n')
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Éves bejövő backfill sikertelen.'
    console.error(`[nav-osa] inbound backfill ${year} failed:`, message)
    await setNavSyncMeta(supabase, tenantId, {
      last_error: message,
      last_error_at: new Date().toISOString()
    })
    return {
      ok: false,
      outboundUpserted: 0,
      inboundUpserted: 0,
      opgFiles: 0,
      opgReceipts: 0,
      message
    }
  }
}

export async function syncAllTenantsNav(
  admin: SupabaseClient
): Promise<{ tenants: number; ok: number; fail: number }> {
  const { data, error } = await admin
    .from('tenant_nav_settings')
    .select(
      'tenant_id, login, password, sign_key, tax_number, osa_enabled, opg_enabled, last_osa_sync_at, last_opg_sync_at, last_error, last_error_at'
    )
    .or('osa_enabled.eq.true,opg_enabled.eq.true')

  if (error) {
    console.error('syncAllTenantsNav', error.message)
    return { tenants: 0, ok: 0, fail: 0 }
  }

  let ok = 0
  let fail = 0
  for (const row of data ?? []) {
    const settings = row as TenantNavSettings
    if (!credentialsFromSettings(settings)) continue
    const result = await syncTenantNav(admin, settings.tenant_id, {
      settings,
      daysBack: 14,
      source: 'cron'
    })
    if (result.ok) ok += 1
    else fail += 1
  }
  return { tenants: (data ?? []).length, ok, fail }
}
