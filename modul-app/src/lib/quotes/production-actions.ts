'use server'

import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'

import { addDaysYmd, budapestTodayYmd, toBudapestYmdFromIso } from '@/lib/home/date'
import { loadWorkCalendar } from '@/lib/orders/late-cutoff'
import { computeReadyEtaYmd } from '@/lib/quotes/production-eta'
import { loadMachineSlips } from '@/lib/quotes/production-machine-slip'
import { quoteRemainingGross } from '@/lib/quotes/payment-labels'
import { loadQuoteCuttingAndEdgeFm } from '@/lib/quotes/suggest-production'
import { enqueueReviewThankSms } from '@/lib/reviews/enqueue'
import { sendQuoteReadySms } from '@/lib/sms/send-ready'
import type { QuoteReadySmsResult } from '@/lib/sms/send-ready'
import {
  canEditKorpuszBarcode,
  isTurinovaBarcode,
  normalizeQuoteBarcode,
  shouldClearBarcodeOnUnassign,
  validateKorpuszBarcode
} from '@/lib/quotes/quote-barcode'
import { normalizeScannerBarcode } from '@/lib/scanner/normalize-wedge'
import { requireWritableTenant } from '@/lib/tenancy/writable-context'

const LIST_PATH = '/ajanlatok'
const ORDERS_PATH = '/megrendelesek'
const BOARD_PATH = '/gyartas'
const HOME_PATH = '/home'

function revalidateOrderPaths(quoteId: string) {
  revalidatePath(LIST_PATH)
  revalidatePath(`${LIST_PATH}/${quoteId}`)
  revalidatePath(ORDERS_PATH)
  revalidatePath(BOARD_PATH)
  revalidatePath(HOME_PATH)
}

/**
 * Találat az első ígérethez (planned_ready_date nem null).
 * L1b előtti rendeléseknél nincs planned → kihagyva a mérésből.
 */
async function recordReadyHitOnFirstSuggestionEvent(input: {
  supabase: SupabaseClient
  tenantId: string
  quoteId: string
  readyAtIso: string
}) {
  const readyYmd = toBudapestYmdFromIso(input.readyAtIso)
  if (!readyYmd) return

  const { data: first, error } = await input.supabase
    .from('production_suggestion_events')
    .select('id, planned_ready_date')
    .eq('tenant_id', input.tenantId)
    .eq('quote_id', input.quoteId)
    .not('planned_ready_date', 'is', null)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (error) {
    console.error('recordReadyHit select', error.message)
    return
  }
  if (!first?.planned_ready_date) return

  const planned = String(first.planned_ready_date).slice(0, 10)
  const { error: updErr } = await input.supabase
    .from('production_suggestion_events')
    .update({
      ready_date: readyYmd,
      hit: readyYmd <= planned
    })
    .eq('id', first.id)
    .eq('tenant_id', input.tenantId)

  if (updErr) {
    console.error('recordReadyHit update', updErr.message)
  }
}

export type ProductionActionResult =
  | { ok: true }
  | { ok: false; message: string }

export type SuggestionSnapshot = {
  machineId: string
  productionDate: string
  readyEta: string
  cuttingFm: number
  edgeFm: number
  hasEdge: boolean
} | null

export async function assignQuoteProduction(input: {
  quoteId: string
  productionMachineId: string
  productionDate: string
  /**
   * Dialógus-ág (nincs DB mező).
   * turinova: kód az első kiadáskor; korpusz: R-B kötelező.
   */
  where: 'turinova' | 'korpusz'
  /** Korpusz: kötelező. Turinova: opcionális (meglévő kód megmarad). */
  barcode?: string | null
  /** Dialógus javaslat — elfogadás naplóhoz (opcionális). */
  suggestionSnapshot?: SuggestionSnapshot
}): Promise<ProductionActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const tenantId = ctx.user.tenantId!
  const productionDate = input.productionDate.trim()
  const machineId = input.productionMachineId.trim()

  if (!machineId) {
    return { ok: false, message: 'Válassz gyártógépet.' }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(productionDate)) {
    return { ok: false, message: 'Érvénytelen gyártás dátum.' }
  }
  if (input.where !== 'turinova' && input.where !== 'korpusz') {
    return { ok: false, message: 'Válaszd ki, hol készül a munka.' }
  }

  const { data: quote, error: quoteError } = await ctx.supabase
    .from('quotes')
    .select('id, status, order_number, in_production_at, barcode')
    .eq('id', input.quoteId)
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .maybeSingle()

  if (quoteError || !quote) {
    return { ok: false, message: 'A megrendelés nem található.' }
  }

  const existingBarcode = normalizeQuoteBarcode(quote.barcode as string | null)

  const { data: planKiadasRows } = await ctx.supabase
    .from('quote_cutting_plans')
    .select('kiadas')
    .eq('tenant_id', tenantId)
    .eq('quote_id', input.quoteId)
  const maxKiadas = Math.max(
    0,
    ...(planKiadasRows ?? []).map((r) => Number(r.kiadas) || 0)
  )

  let barcodeToSave: string | null = existingBarcode || null

  if (input.where === 'korpusz') {
    if (isTurinovaBarcode(existingBarcode)) {
      return {
        ok: false,
        message: 'Turinova vonalkód (R-T) nem cserélhető Korpusz kódra.'
      }
    }
    const scanned = normalizeScannerBarcode(input.barcode ?? '')
    const validated = validateKorpuszBarcode(scanned)
    if (!validated.ok) return { ok: false, message: validated.message }
    if (
      existingBarcode &&
      existingBarcode !== validated.barcode &&
      !canEditKorpuszBarcode(maxKiadas)
    ) {
      return {
        ok: false,
        message:
          'A Korpusz vonalkód már nem módosítható — van kiadott szabásterv.'
      }
    }
    barcodeToSave = validated.barcode
  } else {
    // Turinova: meglévő kód marad (R-B/R-T); újat itt NEM osztunk.
    barcodeToSave = existingBarcode || null
  }

  if (!quote.order_number) {
    return { ok: false, message: 'Nincs megrendelésszám — előbb alakítsd megrendeléssé.' }
  }

  if (quote.status !== 'ordered' && quote.status !== 'in_production') {
    return {
      ok: false,
      message: 'Csak megrendelt vagy gyártásban lévő tétel adható gyártásba.'
    }
  }

  const { data: machine, error: machineError } = await ctx.supabase
    .from('production_machines')
    .select('id, name, machine_type')
    .eq('id', machineId)
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .is('deleted_at', null)
    .maybeSingle()

  if (machineError || !machine) {
    return {
      ok: false,
      message: 'A választott gyártógép nem elérhető. Ellenőrizd a törzsadatot.'
    }
  }

  const { cuttingFm, edgeFm } = await loadQuoteCuttingAndEdgeFm(
    ctx.supabase,
    input.quoteId
  )
  const hasEdge = edgeFm > 0
  const today = budapestTodayYmd()
  const calendar = await loadWorkCalendar(
    ctx.supabase,
    tenantId,
    productionDate < today ? productionDate : today,
    addDaysYmd(productionDate, 21)
  )
  const machineType =
    machine.machine_type === 'manual' ? 'manual' : 'auto'
  const slips = await loadMachineSlips(ctx.supabase, tenantId)
  const machineSlip = slips.get(machine.id as string)?.slipWorkdays ?? 0
  const plannedReadyDate = computeReadyEtaYmd({
    productionDate,
    fm: cuttingFm,
    hasEdge,
    machineType,
    slipWorkdays: machineSlip,
    todayYmd: today,
    calendar
  })
  const sameDayOverride = productionDate === today

  const patch: Record<string, unknown> = {
    production_machine_id: machine.id,
    production_date: productionDate,
    planned_ready_date: plannedReadyDate,
    barcode: barcodeToSave,
    status: 'in_production',
    updated_at: new Date().toISOString()
  }
  if (!quote.in_production_at) {
    patch.in_production_at = new Date().toISOString()
  }

  const { data: updated, error: updateError } = await ctx.supabase
    .from('quotes')
    .update(patch)
    .eq('id', input.quoteId)
    .eq('tenant_id', tenantId)
    .in('status', ['ordered', 'in_production'])
    .is('deleted_at', null)
    .select('id')
    .maybeSingle()

  if (updateError) {
    console.error('assignQuoteProduction', updateError.message)
    if (
      updateError.message.includes('quotes_tenant_barcode_alive') ||
      (updateError.message.includes('duplicate') &&
        updateError.message.includes('barcode'))
    ) {
      return { ok: false, message: 'Ez a vonalkód már használatban van.' }
    }
    return { ok: false, message: 'Nem sikerült gyártásba adni.' }
  }

  if (!updated) {
    return {
      ok: false,
      message: 'A státusz közben megváltozott — frissítsd az oldalt.'
    }
  }

  const snap = input.suggestionSnapshot
  const hadSuggestion = Boolean(snap?.machineId && snap.productionDate)
  const accepted =
    hadSuggestion &&
    !sameDayOverride &&
    snap!.machineId === machine.id &&
    snap!.productionDate === productionDate

  const { error: eventError } = await ctx.supabase
    .from('production_suggestion_events')
    .insert({
      tenant_id: tenantId,
      quote_id: input.quoteId,
      user_id: ctx.user.id,
      had_suggestion: hadSuggestion,
      accepted: hadSuggestion ? accepted : null,
      suggested_machine_id: snap?.machineId ?? null,
      suggested_date: snap?.productionDate ?? null,
      suggested_ready_from: snap?.readyEta ?? null,
      suggested_ready_to: snap?.readyEta ?? null,
      saved_machine_id: machine.id,
      saved_date: productionDate,
      planned_ready_date: plannedReadyDate,
      fm: cuttingFm,
      edge_m: edgeFm,
      has_edge: hasEdge,
      same_day_override: sameDayOverride
    })

  if (eventError) {
    // Mentés sikerült — a napló másodlagos; ne bukjon el a gyártásba adás.
    console.error('production_suggestion_events', eventError.message)
  }

  revalidateOrderPaths(input.quoteId)
  return { ok: true }
}

export async function clearQuoteProduction(
  quoteId: string
): Promise<ProductionActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const tenantId = ctx.user.tenantId!

  const { data: quote, error: quoteErr } = await ctx.supabase
    .from('quotes')
    .select('id, barcode, status')
    .eq('id', quoteId)
    .eq('tenant_id', tenantId)
    .eq('status', 'in_production')
    .is('deleted_at', null)
    .maybeSingle()

  if (quoteErr) {
    console.error('clearQuoteProduction load', quoteErr.message)
    return { ok: false, message: 'Nem sikerült törölni a gyártás hozzárendelést.' }
  }
  if (!quote) {
    return {
      ok: false,
      message: 'Csak gyártásban lévő tételről vehető le a gyártás.'
    }
  }

  const { data: planKiadasRows } = await ctx.supabase
    .from('quote_cutting_plans')
    .select('kiadas')
    .eq('tenant_id', tenantId)
    .eq('quote_id', quoteId)
  const maxKiadas = Math.max(
    0,
    ...(planKiadasRows ?? []).map((r) => Number(r.kiadas) || 0)
  )

  const clearBarcode = shouldClearBarcodeOnUnassign({
    barcode: quote.barcode as string | null,
    maxKiadas
  })

  const patch: Record<string, unknown> = {
    production_machine_id: null,
    production_date: null,
    planned_ready_date: null,
    status: 'ordered',
    updated_at: new Date().toISOString()
  }
  if (clearBarcode) {
    patch.barcode = null
  }

  const { data: updated, error } = await ctx.supabase
    .from('quotes')
    .update(patch)
    .eq('id', quoteId)
    .eq('tenant_id', tenantId)
    .eq('status', 'in_production')
    .is('deleted_at', null)
    .select('id')
    .maybeSingle()

  if (error) {
    console.error('clearQuoteProduction', error.message)
    return { ok: false, message: 'Nem sikerült törölni a gyártás hozzárendelést.' }
  }

  if (!updated) {
    return {
      ok: false,
      message: 'Csak gyártásban lévő tételről vehető le a gyártás.'
    }
  }

  revalidateOrderPaths(quoteId)
  return { ok: true }
}

export type MarkQuoteReadyResult =
  | { ok: true; sms: QuoteReadySmsResult | null }
  | { ok: false; message: string }

/** Gyártásban → Kész. SMS opcionális; fail nem rollbackeli a ready státuszt. */
export async function markQuoteReady(
  quoteId: string,
  options?: { sendSms?: boolean }
): Promise<MarkQuoteReadyResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const tenantId = ctx.user.tenantId!

  const readyAtIso = new Date().toISOString()
  const { data: updated, error } = await ctx.supabase
    .from('quotes')
    .update({
      status: 'ready',
      ready_at: readyAtIso,
      updated_at: readyAtIso
    })
    .eq('id', quoteId)
    .eq('tenant_id', tenantId)
    .eq('status', 'in_production')
    .is('deleted_at', null)
    .select('id, order_number')
    .maybeSingle()

  if (error) {
    console.error('markQuoteReady', error.message)
    return { ok: false, message: 'Nem sikerült készre állítani.' }
  }

  if (!updated) {
    return {
      ok: false,
      message: 'Csak gyártásban lévő megrendelés állítható készre.'
    }
  }

  await recordReadyHitOnFirstSuggestionEvent({
    supabase: ctx.supabase,
    tenantId,
    quoteId,
    readyAtIso
  })

  let sms: QuoteReadySmsResult | null = null
  if (options && typeof options.sendSms === 'boolean') {
    try {
      sms = await sendQuoteReadySms({
        supabase: ctx.supabase,
        tenantId,
        tenantName: ctx.user.companyName || 'Turinova',
        quoteId,
        userId: ctx.user.id,
        sendSms: options.sendSms
      })
    } catch (err) {
      console.error('markQuoteReady sms', err)
      sms = {
        status: 'failed',
        error: err instanceof Error ? err.message : 'SMS hiba'
      }
    }
  }

  // Soft OUT archiválva — docs/68-soft-keszlet-archived.md

  revalidateOrderPaths(quoteId)
  return { ok: true, sms }
}

export type SendQuoteReadySmsStandaloneResult =
  | { ok: true; sms: QuoteReadySmsResult }
  | { ok: false; message: string }

/**
 * Kézi SMS a detailről (első küldés vagy újraküldés).
 * Nem vált státuszt — csak `ready` / `finished` megrendelésen.
 */
export async function sendQuoteReadySmsStandalone(input: {
  quoteId: string
  force?: boolean
}): Promise<SendQuoteReadySmsStandaloneResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const tenantId = ctx.user.tenantId!
  const quoteId = input.quoteId.trim()
  if (!quoteId) {
    return { ok: false, message: 'Hiányzó megrendelés.' }
  }

  const { data: quote, error } = await ctx.supabase
    .from('quotes')
    .select('id, status, order_number')
    .eq('id', quoteId)
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .maybeSingle()

  if (error || !quote) {
    return { ok: false, message: 'Megrendelés nem található.' }
  }
  if (!quote.order_number) {
    return { ok: false, message: 'Csak megrendeléshez küldhető SMS.' }
  }
  if (quote.status !== 'ready' && quote.status !== 'finished') {
    return {
      ok: false,
      message: 'SMS csak kész vagy lezárt megrendeléshez küldhető.'
    }
  }

  try {
    const sms = await sendQuoteReadySms({
      supabase: ctx.supabase,
      tenantId,
      tenantName: ctx.user.companyName || 'Turinova',
      quoteId,
      userId: ctx.user.id,
      sendSms: true,
      force: Boolean(input.force)
    })
    revalidateOrderPaths(quoteId)
    if (sms.status === 'failed') {
      return {
        ok: false,
        message: sms.error || 'SMS sikertelen.'
      }
    }
    if (sms.status === 'skipped') {
      return {
        ok: false,
        message:
          sms.reason === 'already_sent'
            ? 'Az SMS már elment — használd az újraküldést.'
            : sms.reason === 'no_entitlement'
              ? 'Nincs SMS add-on.'
              : sms.reason === 'no_opt_in'
                ? 'Az ügyfél nem kér SMS-t.'
                : sms.reason === 'bad_phone'
                  ? 'Érvénytelen telefonszám.'
                  : sms.reason === 'no_customer'
                    ? 'Nincs ügyfél a megrendelésen.'
                    : sms.reason === 'empty_body'
                      ? 'Üres SMS sablon.'
                      : 'SMS kihagyva.'
      }
    }
    return { ok: true, sms }
  } catch (err) {
    console.error('sendQuoteReadySmsStandalone', err)
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'SMS hiba'
    }
  }
}

export type FinishQuoteHandoverResult =
  | { ok: true; paymentCreated: boolean }
  | { ok: false; message: string }

/** Kész → Lezárva (átadás), opcionális hátralék rögzítéssel. */
export async function finishQuoteHandover(input: {
  quoteId: string
  settleRemaining: boolean
  paymentMethodId?: string
}): Promise<FinishQuoteHandoverResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const tenantId = ctx.user.tenantId!
  const userId = ctx.user.id
  if (!userId) {
    return { ok: false, message: 'Nincs bejelentkezett felhasználó.' }
  }

  const { data: quote, error: quoteError } = await ctx.supabase
    .from('quotes')
    .select('id, status, order_number, total_gross, final_total_gross, payment_status')
    .eq('id', input.quoteId)
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .maybeSingle()

  if (quoteError || !quote) {
    return { ok: false, message: 'A megrendelés nem található.' }
  }

  if (!quote.order_number) {
    return { ok: false, message: 'Nincs megrendelésszám.' }
  }

  if (quote.status !== 'ready') {
    return {
      ok: false,
      message: 'Csak kész státuszú megrendelés adható át.'
    }
  }

  const { data: payments } = await ctx.supabase
    .from('quote_payments')
    .select('amount')
    .eq('quote_id', input.quoteId)
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)

  const totalPaid = Math.round(
    (payments ?? []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  )
  const totalGross = Math.round(
    Number(quote.final_total_gross ?? quote.total_gross) || 0
  )
  const remaining = quoteRemainingGross(totalGross, totalPaid)
  let paymentCreated = false

  if (input.settleRemaining && remaining > 0) {
    const methodId = input.paymentMethodId?.trim() ?? ''
    if (!methodId) {
      return { ok: false, message: 'Válassz fizetési módot a hátralékhoz.' }
    }

    const { data: method, error: methodError } = await ctx.supabase
      .from('payment_methods')
      .select('id, name')
      .eq('id', methodId)
      .eq('tenant_id', tenantId)
      .eq('active', true)
      .is('deleted_at', null)
      .maybeSingle()

    if (methodError || !method) {
      return {
        ok: false,
        message: 'A választott fizetési mód nem elérhető.'
      }
    }

    const { error: insertError } = await ctx.supabase
      .from('quote_payments')
      .insert({
        tenant_id: tenantId,
        quote_id: input.quoteId,
        amount: remaining,
        payment_method_id: method.id,
        payment_method_name: method.name,
        comment: 'Átadáskori hátralék',
        payment_date: new Date().toISOString(),
        created_by: userId
      })

    if (insertError) {
      console.error('finishQuoteHandover payment', insertError.message)
      return {
        ok: false,
        message: 'Nem sikerült rögzíteni a hátralékot — átadás megszakítva.'
      }
    }
    paymentCreated = true
  }

  const { data: updated, error: updateError } = await ctx.supabase
    .from('quotes')
    .update({
      status: 'finished',
      finished_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq('id', input.quoteId)
    .eq('tenant_id', tenantId)
    .eq('status', 'ready')
    .is('deleted_at', null)
    .select('id, customer_id')
    .maybeSingle()

  if (updateError) {
    console.error('finishQuoteHandover', updateError.message)
    return { ok: false, message: 'Nem sikerült lezárni az átadást.' }
  }

  if (!updated) {
    return {
      ok: false,
      message: 'A státusz közben megváltozott — frissítsd az oldalt.'
    }
  }

  await enqueueReviewThankSms(ctx.supabase, {
    tenantId,
    customerId: (updated.customer_id as string | null) ?? null,
    quoteId: input.quoteId,
    userId
  })

  revalidateOrderPaths(input.quoteId)
  return { ok: true, paymentCreated }
}

export type BulkSilentFinishSkip = {
  id: string
  orderNumber: string | null
  reason: string
}

export type BulkSilentFinishResult =
  | {
      ok: true
      finished: number
      skipped: BulkSilentFinishSkip[]
    }
  | { ok: false; message: string }

const BULK_SILENT_FINISH_MAX = 100

/**
 * Utólagos / csendes lezárás (bulk): ready → finished.
 * Nincs átvételi blokk (kliens nem nyomtat), nincs értékelő SMS sor.
 * Hátralékot nem szedi be — a payment_status megmarad.
 */
export async function bulkFinishQuotesSilent(input: {
  quoteIds: string[]
}): Promise<BulkSilentFinishResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const tenantId = ctx.user.tenantId!
  const ids = [
    ...new Set(
      (input.quoteIds ?? [])
        .map((id) => String(id ?? '').trim())
        .filter(Boolean)
    )
  ].slice(0, BULK_SILENT_FINISH_MAX)

  if (ids.length === 0) {
    return { ok: false, message: 'Nincs kijelölt megrendelés.' }
  }

  const { data: rows, error: loadError } = await ctx.supabase
    .from('quotes')
    .select('id, status, order_number, archived_at, deleted_at')
    .eq('tenant_id', tenantId)
    .in('id', ids)

  if (loadError) {
    console.error('bulkFinishQuotesSilent load', loadError.message)
    return { ok: false, message: 'Nem sikerült betölteni a megrendeléseket.' }
  }

  const byId = new Map(
    (rows ?? []).map((r) => [r.id as string, r] as const)
  )
  const skipped: BulkSilentFinishSkip[] = []
  const eligible: string[] = []

  for (const id of ids) {
    const row = byId.get(id)
    if (!row) {
      skipped.push({ id, orderNumber: null, reason: 'Nem található.' })
      continue
    }
    if (row.deleted_at) {
      skipped.push({
        id,
        orderNumber: (row.order_number as string | null) ?? null,
        reason: 'Törölt.'
      })
      continue
    }
    if (row.archived_at) {
      skipped.push({
        id,
        orderNumber: (row.order_number as string | null) ?? null,
        reason: 'Archív.'
      })
      continue
    }
    if (!row.order_number) {
      skipped.push({ id, orderNumber: null, reason: 'Nincs megrendelésszám.' })
      continue
    }
    if (row.status !== 'ready') {
      skipped.push({
        id,
        orderNumber: row.order_number as string,
        reason: 'Nem kész státusz.'
      })
      continue
    }
    eligible.push(id)
  }

  let finished = 0
  const finishedAt = new Date().toISOString()

  for (const id of eligible) {
    const { data: updated, error: updateError } = await ctx.supabase
      .from('quotes')
      .update({
        status: 'finished',
        finished_at: finishedAt,
        updated_at: finishedAt
      })
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .eq('status', 'ready')
      .is('deleted_at', null)
      .is('archived_at', null)
      .select('id, order_number')
      .maybeSingle()

    if (updateError) {
      console.error('bulkFinishQuotesSilent update', updateError.message)
      skipped.push({
        id,
        orderNumber: (byId.get(id)?.order_number as string | null) ?? null,
        reason: 'Mentés sikertelen.'
      })
      continue
    }
    if (!updated) {
      skipped.push({
        id,
        orderNumber: (byId.get(id)?.order_number as string | null) ?? null,
        reason: 'Közben megváltozott.'
      })
      continue
    }
    finished += 1
    revalidateOrderPaths(id)
  }

  revalidatePath(ORDERS_PATH)
  revalidatePath(HOME_PATH)

  return { ok: true, finished, skipped }
}
