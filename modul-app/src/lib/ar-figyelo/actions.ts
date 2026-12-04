'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'

import {
  applyPriceChange,
  loadMaterialPrices,
  revertPriceChange
} from '@/lib/ar-figyelo/apply'
import { deltaPct, humanizeSkipReason } from '@/lib/ar-figyelo/engine'
import { parseArProfileKey } from '@/lib/ar-figyelo/profiles'
import {
  reevaluateStoredInvoices,
  runArFigyelo,
  type ArFigyeloSyncStats
} from '@/lib/ar-figyelo/sync'
import {
  AR_FIGYELO_PAGE,
  PRICE_DELTA_EPS_PCT,
  type MaterialKind,
  type PriceUnit
} from '@/lib/ar-figyelo/types'
import { budapestNowParts } from '@/lib/nav/forgalom-range'
import {
  credentialsFromSettings,
  getNavSettings
} from '@/lib/nav/settings'
import { requireWritableTenant } from '@/lib/tenancy/writable-context'

export type ArFigyeloActionResult =
  | { ok: true; message?: string }
  | { ok: false; message: string }

const AR_FIGYELO_SETTINGS_PAGE = '/ar-figyelo/beallitasok'

function revalidateArFigyelo(materialKind?: string | null, materialId?: string | null) {
  revalidatePath(AR_FIGYELO_PAGE)
  revalidatePath(AR_FIGYELO_SETTINGS_PAGE)
  revalidatePath('/beszallitok')
  if (materialKind === 'sheet' && materialId) {
    revalidatePath('/torzsadatok/alapanyagok/tablas-anyagok')
    revalidatePath(`/torzsadatok/alapanyagok/tablas-anyagok/${materialId}`)
  }
  if (materialKind === 'linear' && materialId) {
    revalidatePath('/torzsadatok/alapanyagok/szalas-anyagok')
    revalidatePath(`/torzsadatok/alapanyagok/szalas-anyagok/${materialId}`)
  }
  if (materialKind === 'accessory' && materialId) {
    revalidatePath('/torzsadatok/alapanyagok/termekek')
    revalidatePath(`/torzsadatok/alapanyagok/termekek/${materialId}`)
  }
}

async function requireArFigyelo() {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false as const, message: ctx.message }
  if (!ctx.user.allowedPages.includes(AR_FIGYELO_PAGE)) {
    return { ok: false as const, message: 'Nincs jogosultságod az Ár figyelőhöz.' }
  }
  return ctx
}

/** Anyagonként egy fő beszállító: ha már van másik, az új párosítás nem fő. */
async function isPrimaryForNewMap(
  supabase: SupabaseClient,
  tenantId: string,
  kind: MaterialKind,
  materialId: string,
  supplierId: string
): Promise<boolean> {
  const { data } = await supabase
    .from('supplier_material_maps')
    .select('supplier_id')
    .eq('tenant_id', tenantId)
    .eq('material_kind', kind)
    .eq('material_id', materialId)
    .eq('is_primary', true)
    .neq('supplier_id', supplierId)
    .limit(1)
  return (data ?? []).length === 0
}

function statsMessage(stats: ArFigyeloSyncStats): string {
  const parts: string[] = []
  if (stats.newPending > 0) {
    parts.push(`${stats.newPending} árváltozás vár rád`)
  }
  return parts.join(', ')
}

export async function dismissPriceProposalAction(
  proposalId: string
): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx

  const { error } = await ctx.supabase
    .from('material_price_proposals')
    .update({
      status: 'dismissed',
      decided_by: 'user',
      resolved_at: new Date().toISOString(),
      resolved_by: ctx.user.id,
      updated_at: new Date().toISOString()
    })
    .eq('tenant_id', ctx.user.tenantId!)
    .eq('id', proposalId)
    .in('status', ['pending', 'needs_match'])

  if (error) return { ok: false, message: error.message }
  revalidateArFigyelo()
  return { ok: true }
}

/** Ismeretlen tétel csoport: mindig kihagy — ignore minta + skip. */
export async function ignoreMatchGroupAction(input: {
  proposalIds: string[]
  pattern: string
  supplierId: string | null
}): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx

  const tenantId = ctx.user.tenantId!
  const pattern = input.pattern.trim()
  if (!pattern) {
    return { ok: false, message: 'Nincs minta a kihagyáshoz.' }
  }
  if (!input.supplierId) {
    return { ok: false, message: 'Nincs beszállító a kihagyáshoz.' }
  }
  const ids = [...new Set(input.proposalIds.filter(Boolean))]
  if (ids.length === 0) {
    return { ok: false, message: 'Nincs kijelölt tétel.' }
  }

  const { error: ignErr } = await ctx.supabase
    .from('supplier_ar_figyelo_ignores')
    .upsert(
      {
        tenant_id: tenantId,
        supplier_id: input.supplierId,
        pattern,
        created_by: ctx.user.id
      },
      { onConflict: 'tenant_id,supplier_id,pattern' }
    )
  if (ignErr) return { ok: false, message: ignErr.message }

  const { error } = await ctx.supabase
    .from('material_price_proposals')
    .update({
      status: 'skipped_noise',
      skip_reason: 'user_ignored',
      resolved_at: new Date().toISOString(),
      resolved_by: ctx.user.id,
      updated_at: new Date().toISOString()
    })
    .eq('tenant_id', tenantId)
    .in('id', ids)
    .eq('status', 'needs_match')

  if (error) return { ok: false, message: error.message }
  revalidateArFigyelo()
  return { ok: true }
}

const BULK_MAX_GROUPS = 100

/** Több ismeretlen csoport: mindig kihagy (ignore + skip). */
export async function bulkIgnoreMatchGroupsAction(
  groups: Array<{
    proposalIds: string[]
    pattern: string
    supplierId: string
  }>
): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx

  const cleaned = groups
    .map((g) => ({
      proposalIds: [...new Set(g.proposalIds.filter(Boolean))],
      pattern: g.pattern.trim(),
      supplierId: g.supplierId
    }))
    .filter((g) => g.pattern && g.supplierId && g.proposalIds.length > 0)
    .slice(0, BULK_MAX_GROUPS)

  if (cleaned.length === 0) {
    return { ok: false, message: 'Nincs kijelölt tétel.' }
  }

  let okN = 0
  let failN = 0
  let lastErr: string | null = null
  for (const g of cleaned) {
    const r = await ignoreMatchGroupAction(g)
    if (r.ok) okN += 1
    else {
      failN += 1
      lastErr = r.message
    }
  }

  revalidateArFigyelo()
  if (okN === 0) {
    return { ok: false, message: lastErr ?? 'A kijelöltek kihagyása sikertelen.' }
  }
  if (failN > 0) {
    return {
      ok: true,
      message: `${okN} kihagyva, ${failN} sikertelen${lastErr ? ` (${lastErr})` : ''}.`
    }
  }
  return {
    ok: true,
    message:
      okN === 1
        ? 'Kihagyva — a következő számlákon sem jön elő.'
        : `${okN} tétel kihagyva — a következő számlákon sem jönnek elő.`
  }
}

/** Több árváltozás: maradjon a régi ár. */
export async function bulkDismissPendingAction(
  proposalIds: string[]
): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx

  const ids = [...new Set(proposalIds.filter(Boolean))].slice(0, BULK_MAX_GROUPS)
  if (ids.length === 0) {
    return { ok: false, message: 'Nincs kijelölt tétel.' }
  }

  const { error } = await ctx.supabase
    .from('material_price_proposals')
    .update({
      status: 'dismissed',
      decided_by: 'user',
      resolved_at: new Date().toISOString(),
      resolved_by: ctx.user.id,
      updated_at: new Date().toISOString()
    })
    .eq('tenant_id', ctx.user.tenantId!)
    .in('id', ids)
    .eq('status', 'pending')

  if (error) return { ok: false, message: error.message }
  revalidateArFigyelo()
  return {
    ok: true,
    message:
      ids.length === 1
        ? 'A régi ár maradt.'
        : `${ids.length} tételnél a régi ár maradt.`
  }
}

/** Több árváltozás: frissítem (egyenként, a frissességi ellenőrzéssel). */
export async function bulkAcceptPendingAction(
  proposalIds: string[],
  opts?: { recalcSell?: boolean }
): Promise<ArFigyeloActionResult> {
  const ids = [...new Set(proposalIds.filter(Boolean))].slice(0, BULK_MAX_GROUPS)
  if (ids.length === 0) return { ok: false, message: 'Nincs kijelölt tétel.' }
  let okN = 0
  let lastErr: string | null = null
  for (const id of ids) {
    const r = await acceptPriceProposalAction({
      proposalId: id,
      recalcSell: opts?.recalcSell
    })
    if (r.ok) okN += 1
    else lastErr = r.message
  }
  revalidateArFigyelo()
  if (okN === 0) return { ok: false, message: lastErr ?? 'Nem sikerült frissíteni.' }
  const failN = ids.length - okN
  return {
    ok: true,
    message:
      failN > 0
        ? `${okN} ár frissítve, ${failN} nem (${lastErr}).`
        : `${okN} ár frissítve.`
  }
}

/**
 * Régi számlák betöltése (év eleje óta). Árat csak az utolsó számlából
 * javasol; árat nem módosít.
 */
export async function backfillArFigyeloYearAction(
  year?: number
): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx

  const now = budapestNowParts()
  const y = year ?? now.year
  if (!Number.isInteger(y) || y < 2020 || y > now.year) {
    return { ok: false, message: 'Érvénytelen év.' }
  }

  const settings = await getNavSettings(ctx.supabase, ctx.user.tenantId!)
  if (!settings?.osa_enabled) {
    return { ok: false, message: 'Az Online Számla nincs bekapcsolva (Beállítások → NAV).' }
  }
  const creds = credentialsFromSettings(settings)
  if (!creds) {
    return { ok: false, message: 'Hiányos NAV adat (Beállítások → NAV).' }
  }

  // A számlafejlécek kellenek előbb — így egy gomb elég, nincs sorrendi hiba.
  const { backfillInboundYear } = await import('@/lib/nav/sync')
  const inbound = await backfillInboundYear(ctx.supabase, ctx.user.tenantId!, y)
  if (!inbound.ok) {
    return { ok: false, message: inbound.message || 'A bejövő számlák letöltése nem sikerült.' }
  }

  const af = await runArFigyelo(ctx.supabase, ctx.user.tenantId!, creds, {
    source: 'backfill',
    fromDate: `${y}-01-01`,
    daysBack: 370,
    maxInvoices: 200
  })
  revalidateArFigyelo()
  if (!af.ok) {
    return { ok: false, message: af.error ?? 'A régi számlák betöltése megszakadt.' }
  }
  return {
    ok: true,
    message: `${af.invoices} számlát néztünk át. ${af.newPending} árváltozás és ${af.newUnknown} ismeretlen tétel vár rád.`
  }
}

/** „Frissítés most” — ugyanaz, mint a reggeli automatikus ellenőrzés. */
export async function runArFigyeloNowAction(): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx
  const { syncTenantNav } = await import('@/lib/nav/sync')
  const result = await syncTenantNav(ctx.supabase, ctx.user.tenantId!, {
    daysBack: 14,
    source: 'manual'
  })
  revalidateArFigyelo()
  if (!result.ok) {
    return { ok: false, message: result.message || 'A frissítés nem sikerült.' }
  }
  return { ok: true, message: 'Megnéztük a számlákat.' }
}

export async function acceptPriceProposalAction(input: {
  proposalId: string
  recalcSell?: boolean
}): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx

  const tenantId = ctx.user.tenantId!
  const { data: prop, error: loadErr } = await ctx.supabase
    .from('material_price_proposals')
    .select(
      'id, status, material_kind, material_id, proposed_price_net, old_price_net, price_unit, invoice_number, invoice_issue_date, supplier_id, skip_reason'
    )
    .eq('tenant_id', tenantId)
    .eq('id', input.proposalId)
    .maybeSingle()

  if (loadErr) return { ok: false, message: loadErr.message }
  if (!prop) return { ok: false, message: 'A javaslat nem található.' }
  if (prop.status !== 'pending') {
    return { ok: false, message: 'Ez a sor már nincs döntésre várva.' }
  }
  if (!prop.material_id || !prop.material_kind) {
    return { ok: false, message: 'Nincs párosított anyag.' }
  }
  const newPrice = Number(prop.proposed_price_net)
  if (!Number.isFinite(newPrice) || newPrice < 0) {
    return { ok: false, message: 'Érvénytelen javasolt ár.' }
  }
  const kind = prop.material_kind as MaterialKind

  // Közben valaki átírhatta a törzsárat — ne írjuk felül vakon.
  const aligned = String(prop.skip_reason ?? '').startsWith('aligned_')
  if (!aligned && prop.old_price_net != null) {
    const mat = await loadMaterialPrices(ctx.supabase, tenantId, kind, prop.material_id)
    const current = mat?.purchase_price_net ?? null
    const stored = Number(prop.old_price_net)
    if (current != null && Math.abs(current - stored) > Math.max(1, stored * 0.005)) {
      const d = deltaPct(current, newPrice)
      if (d != null && Math.abs(d) < PRICE_DELTA_EPS_PCT) {
        await ctx.supabase
          .from('material_price_proposals')
          .update({
            status: 'dismissed',
            skip_reason: 'superseded',
            resolved_at: new Date().toISOString(),
            resolved_by: ctx.user.id,
            updated_at: new Date().toISOString()
          })
          .eq('tenant_id', tenantId)
          .eq('id', prop.id)
        revalidateArFigyelo(kind, prop.material_id)
        return { ok: true, message: 'Közben már valaki beírta ezt az árat — nincs teendő.' }
      }
      await ctx.supabase
        .from('material_price_proposals')
        .update({
          old_price_net: current,
          delta_pct: d,
          updated_at: new Date().toISOString()
        })
        .eq('tenant_id', tenantId)
        .eq('id', prop.id)
      revalidateArFigyelo(kind, prop.material_id)
      return {
        ok: false,
        message: `Közben megváltozott a beszerzési ár (most ${current.toLocaleString('hu-HU')} Ft). Frissítettük a sort — nézd meg újra.`
      }
    }
  }

  const r = await applyPriceChange(ctx.supabase, {
    tenantId,
    proposalId: prop.id as string,
    kind,
    materialId: prop.material_id as string,
    newPrice,
    priceUnit: prop.price_unit as PriceUnit,
    recalcSell: Boolean(input.recalcSell),
    auto: false,
    userId: ctx.user.id,
    supplierId: (prop.supplier_id as string | null) ?? null,
    invoiceNumber: (prop.invoice_number as string | null) ?? null,
    invoiceIssueDate: (prop.invoice_issue_date as string | null) ?? null
  })
  if (!r.ok) return r

  revalidateArFigyelo(kind, prop.material_id as string)
  return { ok: true }
}

/** Napló: ár visszaállítása (csak ha azóta nem változott). */
export async function revertPriceHistoryAction(
  historyId: string
): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx
  const r = await revertPriceChange(
    ctx.supabase,
    ctx.user.tenantId!,
    historyId,
    ctx.user.id
  )
  if (!r.ok) return r
  revalidateArFigyelo(r.kind, r.materialId)
  return { ok: true, message: 'Visszaállítottuk a régi árat.' }
}

/** Kihagyott sorok visszahozása: zajszűrő nélkül újraértékeljük. */
export async function restoreSkippedAction(
  proposalIds: string[]
): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx
  const tenantId = ctx.user.tenantId!
  const ids = [...new Set(proposalIds.filter(Boolean))].slice(0, BULK_MAX_GROUPS)
  if (ids.length === 0) return { ok: false, message: 'Nincs kijelölt tétel.' }

  const { error } = await ctx.supabase
    .from('material_price_proposals')
    .update({
      status: 'needs_match',
      skip_reason: 'user_restored',
      resolved_at: null,
      resolved_by: null,
      updated_at: new Date().toISOString()
    })
    .eq('tenant_id', tenantId)
    .in('id', ids)
    .eq('status', 'skipped_noise')
  if (error) return { ok: false, message: error.message }

  const stats = await reevaluateStoredInvoices(ctx.supabase, tenantId, {
    proposalIds: ids
  })
  revalidateArFigyelo()
  const extra = statsMessage(stats)
  return {
    ok: true,
    message: extra
      ? `Visszahozva: ${extra}.`
      : 'Visszahozva — a Teendők között találod.'
  }
}

export async function saveMaterialMapAction(input: {
  proposalId: string
  /** Csoport párosítás: az összes ismeretlen sor */
  proposalIds?: string[]
  materialKind: 'sheet' | 'linear' | 'accessory'
  materialId: string
  /** Opcionális — ha üres, a számlasorból számoljuk. */
  externalCode?: string
}): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx

  const tenantId = ctx.user.tenantId!
  const targetIds = [
    ...new Set([input.proposalId, ...(input.proposalIds ?? [])].filter(Boolean))
  ]

  const { data: props, error: loadErr } = await ctx.supabase
    .from('material_price_proposals')
    .select('id, supplier_id, invoice_line_id, group_key, line_description')
    .eq('tenant_id', tenantId)
    .in('id', targetIds)

  if (loadErr) return { ok: false, message: loadErr.message }
  const list = props ?? []
  if (list.length === 0) return { ok: false, message: 'A javaslat nem található.' }
  const supplierId = list.find((p) => p.supplier_id)?.supplier_id as string | undefined
  if (!supplierId) return { ok: false, message: 'A javaslatnál nincs beszállító.' }

  const { resolveExternalMapCode } = await import('@/lib/ar-figyelo/map-code')
  const primary = list.find((p) => p.id === input.proposalId) ?? list[0]!
  let code = input.externalCode?.trim().toLowerCase() || ''
  if (!code && primary.invoice_line_id) {
    const { data: lineForCode } = await ctx.supabase
      .from('nav_inbound_invoice_lines')
      .select('product_codes, description')
      .eq('id', primary.invoice_line_id)
      .maybeSingle()
    code =
      resolveExternalMapCode({
        productCodes: Array.isArray(lineForCode?.product_codes)
          ? (lineForCode!.product_codes as string[])
          : [],
        description:
          (lineForCode?.description as string) ||
          (primary.line_description as string) ||
          null,
        groupKey: (primary.group_key as string) || null
      }) ?? ''
  }
  if (!code) {
    code =
      resolveExternalMapCode({
        description: (primary.line_description as string) || null,
        groupKey: (primary.group_key as string) || null
      }) ?? ''
  }
  if (!code) {
    return {
      ok: false,
      message: 'Ehhez a tételhez nincs se cikkszám, se név a számlán — nem menthető.'
    }
  }

  const isPrimary = await isPrimaryForNewMap(
    ctx.supabase,
    tenantId,
    input.materialKind,
    input.materialId,
    supplierId
  )
  const { error: mapErr } = await ctx.supabase
    .from('supplier_material_maps')
    .upsert(
      {
        tenant_id: tenantId,
        supplier_id: supplierId,
        external_code: code,
        material_kind: input.materialKind,
        material_id: input.materialId,
        is_primary: isPrimary,
        created_by: ctx.user.id
      },
      { onConflict: 'tenant_id,supplier_id,external_code' }
    )
  if (mapErr) return { ok: false, message: mapErr.message }

  const stats = await reevaluateStoredInvoices(ctx.supabase, tenantId, {
    proposalIds: targetIds
  })
  revalidateArFigyelo(input.materialKind, input.materialId)

  const extra = statsMessage(stats)
  if (extra) return { ok: true, message: `Megjegyeztük. ${extra}.` }

  const { data: after } = await ctx.supabase
    .from('material_price_proposals')
    .select('status, skip_reason')
    .eq('tenant_id', tenantId)
    .in('id', targetIds)
  const stuck = (after ?? []).find((r) => r.status === 'needs_match')
  if (stuck) {
    return {
      ok: false,
      message: `Megjegyeztük, de az ár nem számolható: ${humanizeSkipReason(stuck.skip_reason as string | null)}. Ellenőrizd az anyag méretét / mértékegységét.`
    }
  }
  return {
    ok: true,
    message: 'Megjegyeztük — legközelebb magától felismeri. Most nincs érdemi árkülönbség.'
  }
}

/** Anyag adatlap: beszállítói cikkszám párosítás felvétele / átírása. */
export async function upsertMaterialSupplierMapAction(input: {
  materialKind: 'sheet' | 'linear' | 'accessory'
  materialId: string
  supplierId: string
  externalCode: string
}): Promise<ArFigyeloActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const tenantId = ctx.user.tenantId!
  const code = input.externalCode.trim().toLowerCase()
  if (!code) return { ok: false, message: 'Add meg a beszállítói cikkszámot.' }
  if (!input.supplierId) return { ok: false, message: 'Válassz beszállítót.' }
  if (!input.materialId) return { ok: false, message: 'Hiányzik az anyag.' }

  const isPrimary = await isPrimaryForNewMap(
    ctx.supabase,
    tenantId,
    input.materialKind,
    input.materialId,
    input.supplierId
  )
  const { error } = await ctx.supabase.from('supplier_material_maps').upsert(
    {
      tenant_id: tenantId,
      supplier_id: input.supplierId,
      external_code: code,
      material_kind: input.materialKind,
      material_id: input.materialId,
      is_primary: isPrimary,
      created_by: ctx.user.id
    },
    { onConflict: 'tenant_id,supplier_id,external_code' }
  )
  if (error) return { ok: false, message: error.message }

  revalidateArFigyelo(input.materialKind, input.materialId)
  return { ok: true }
}

/** Anyag adatlap: ez a beszállító legyen a fő (csak ő frissíthet automatikusan). */
export async function setPrimarySupplierAction(input: {
  materialKind: 'sheet' | 'linear' | 'accessory'
  materialId: string
  supplierId: string
}): Promise<ArFigyeloActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }
  const tenantId = ctx.user.tenantId!

  const { error: offErr } = await ctx.supabase
    .from('supplier_material_maps')
    .update({ is_primary: false })
    .eq('tenant_id', tenantId)
    .eq('material_kind', input.materialKind)
    .eq('material_id', input.materialId)
    .neq('supplier_id', input.supplierId)
  if (offErr) return { ok: false, message: offErr.message }

  const { error: onErr } = await ctx.supabase
    .from('supplier_material_maps')
    .update({ is_primary: true })
    .eq('tenant_id', tenantId)
    .eq('material_kind', input.materialKind)
    .eq('material_id', input.materialId)
    .eq('supplier_id', input.supplierId)
  if (onErr) return { ok: false, message: onErr.message }

  revalidateArFigyelo(input.materialKind, input.materialId)
  return { ok: true }
}

export async function deleteMaterialSupplierMapAction(
  mapId: string
): Promise<ArFigyeloActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const tenantId = ctx.user.tenantId!
  const { data: row, error: loadErr } = await ctx.supabase
    .from('supplier_material_maps')
    .select('id, material_kind, material_id')
    .eq('tenant_id', tenantId)
    .eq('id', mapId)
    .maybeSingle()

  if (loadErr) return { ok: false, message: loadErr.message }
  if (!row) return { ok: false, message: 'A párosítás nem található.' }

  const { error } = await ctx.supabase
    .from('supplier_material_maps')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('id', mapId)

  if (error) return { ok: false, message: error.message }

  revalidateArFigyelo(row.material_kind as string, row.material_id as string)
  return { ok: true }
}

/** Beállítások: „eladási árat is” alapértéke. Automatikus árfrissítés nincs. */
export async function saveArFigyeloSettingsAction(input: {
  recalcSellDefault: boolean
}): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx
  const { error } = await ctx.supabase.from('ar_figyelo_settings').upsert(
    {
      tenant_id: ctx.user.tenantId!,
      auto_apply_enabled: false,
      auto_recalc_sell: Boolean(input.recalcSellDefault),
      updated_by: ctx.user.id,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'tenant_id' }
  )
  if (error) return { ok: false, message: error.message }
  revalidateArFigyelo()
  return { ok: true, message: 'Mentve.' }
}

/** Beállítások: beszállító számla-profilja (null = automatikus felismerés). */
export async function setSupplierArProfileAction(input: {
  supplierId: string
  profile: string | null
}): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx
  const key = input.profile ? parseArProfileKey(input.profile) : null
  if (input.profile && !key) return { ok: false, message: 'Ismeretlen profil.' }
  const { error } = await ctx.supabase
    .from('suppliers')
    .update({ ar_profile: key })
    .eq('tenant_id', ctx.user.tenantId!)
    .eq('id', input.supplierId)
  if (error) return { ok: false, message: error.message }
  revalidateArFigyelo()
  return { ok: true, message: 'Mentve.' }
}

/** Beállítások: kihagyási minta törlése. */
export async function deleteIgnorePatternAction(
  ignoreId: string
): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx
  const { error } = await ctx.supabase
    .from('supplier_ar_figyelo_ignores')
    .delete()
    .eq('tenant_id', ctx.user.tenantId!)
    .eq('id', ignoreId)
  if (error) return { ok: false, message: error.message }
  revalidateArFigyelo()
  return { ok: true, message: 'Törölve — a következő ellenőrzéstől újra figyeljük.' }
}

export async function runArFigyeloAiMatchAction(input?: {
  limit?: number
}): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx

  try {
    const { runArFigyeloAiMatch } = await import('@/lib/ar-figyelo/match-run')
    const stats = await runArFigyeloAiMatch(ctx.supabase, ctx.user.tenantId!, {
      limit: input?.limit
    })
    revalidateArFigyelo()
    return {
      ok: true,
      message:
        stats.groupsSeen === 0
          ? 'Nincs új ismeretlen tétel.'
          : `${stats.suggested} tippet találtunk ${stats.groupsSeen} tételre.`
    }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'A tippek keresése nem sikerült.'
    }
  }
}

export async function acceptAiMatchAction(input: {
  proposalId: string
  proposalIds?: string[]
  materialKind: 'sheet' | 'linear' | 'accessory'
  materialId: string
}): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx

  const tenantId = ctx.user.tenantId!
  const ids = [
    ...new Set([input.proposalId, ...(input.proposalIds ?? [])].filter(Boolean))
  ]

  const mapResult = await saveMaterialMapAction(input)
  if (!mapResult.ok) return mapResult

  await ctx.supabase
    .from('material_price_proposals')
    .update({
      ai_match_status: 'accepted',
      updated_at: new Date().toISOString()
    })
    .eq('tenant_id', tenantId)
    .in('id', ids)

  revalidateArFigyelo(input.materialKind, input.materialId)
  return mapResult
}

export async function rejectAiMatchAction(input: {
  proposalIds: string[]
}): Promise<ArFigyeloActionResult> {
  const ctx = await requireArFigyelo()
  if (!ctx.ok) return ctx

  const ids = [...new Set(input.proposalIds.filter(Boolean))]
  if (ids.length === 0) return { ok: false, message: 'Nincs kijelölt tétel.' }

  const { error } = await ctx.supabase
    .from('material_price_proposals')
    .update({
      ai_match_status: 'rejected',
      updated_at: new Date().toISOString()
    })
    .eq('tenant_id', ctx.user.tenantId!)
    .in('id', ids)
    .eq('ai_match_status', 'suggested')

  if (error) return { ok: false, message: error.message }
  revalidateArFigyelo()
  return { ok: true }
}

/** Kijelölt ismeretlen tételek: a tippet fogadom (soronként a saját tippje). */
export async function bulkAcceptAiTipsAction(
  groups: Array<{
    proposalIds: string[]
    materialKind: 'sheet' | 'linear' | 'accessory'
    materialId: string
  }>
): Promise<ArFigyeloActionResult> {
  const cleaned = groups
    .filter((g) => g.proposalIds.length > 0 && g.materialId)
    .slice(0, 50)
  if (cleaned.length === 0) {
    return { ok: false, message: 'A kijelöltek között nincs tipp.' }
  }
  let okN = 0
  let lastErr: string | null = null
  for (const g of cleaned) {
    const r = await acceptAiMatchAction({
      proposalId: g.proposalIds[0]!,
      proposalIds: g.proposalIds,
      materialKind: g.materialKind,
      materialId: g.materialId
    })
    if (r.ok) okN += 1
    else lastErr = r.message
  }
  revalidateArFigyelo()
  if (okN === 0) return { ok: false, message: lastErr ?? 'Nem sikerült párosítani.' }
  const failN = cleaned.length - okN
  return {
    ok: true,
    message:
      failN > 0
        ? `${okN} tétel párosítva, ${failN} nem (${lastErr}).`
        : `${okN} tétel párosítva — legközelebb magától felismeri.`
  }
}
