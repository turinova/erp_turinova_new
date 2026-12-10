'use server'

import { revalidatePath } from 'next/cache'

import { getSessionUser } from '@/lib/auth/session'
import {
  applySheetPriceChange,
  loadSheetPrices,
  revertSheetPriceChange
} from '@/lib/price-watch/apply'
import { convertToMasterPrice, deltaPct } from '@/lib/price-watch/convert'
import { bestTip } from '@/lib/price-watch/match-tip'
import {
  PRICE_WATCH_MANUAL_DAYS,
  PRICE_WATCH_PAGE
} from '@/lib/price-watch/types'
import { createClient } from '@/lib/supabase/server'

export type PriceWatchActionResult =
  | { ok: true; message?: string }
  | { ok: false; message: string }

function revalidate(materialId?: string) {
  revalidatePath('/ar-figyelo')
  if (materialId) {
    revalidatePath(
      `/torzsadatok/alapanyagok/tablas-anyagok/${materialId}`
    )
  }
}

async function requireWriter() {
  const user = await getSessionUser()
  if (!user?.tenantId) return { ok: false as const, message: 'Nincs aktív céged.' }
  if (!user.allowedPages.includes(PRICE_WATCH_PAGE)) {
    return { ok: false as const, message: 'Nincs jogosultságod.' }
  }
  const supabase = await createClient()
  if (!supabase) return { ok: false as const, message: 'Az adatbázis nem elérhető.' }
  return { ok: true as const, user, supabase, tenantId: user.tenantId }
}

/** „Frissítés most” — NAV + figyelt beszállítók (Fa-Feri / ER-FA) ár figyelő. */
export async function runPriceWatchNowAction(): Promise<PriceWatchActionResult> {
  const ctx = await requireWriter()
  if (!ctx.ok) return ctx
  const { syncTenantNav } = await import('@/lib/nav/sync')
  const result = await syncTenantNav(ctx.supabase, ctx.tenantId, {
    daysBack: PRICE_WATCH_MANUAL_DAYS,
    source: 'manual'
  })
  revalidate()
  if (!result.ok) {
    return { ok: false, message: result.message || 'A frissítés nem sikerült.' }
  }
  return {
    ok: true,
    message: 'Megnéztük a figyelt beszállítók számláit (utolsó ~3 hónap).'
  }
}

export async function acceptPriceChangeAction(input: {
  changeId: string
}): Promise<PriceWatchActionResult> {
  const ctx = await requireWriter()
  if (!ctx.ok) return ctx

  const { data: ch, error } = await ctx.supabase
    .from('price_watch_changes')
    .select(
      'id, status, material_kind, material_id, price_per_unit, price_unit, base_price, supplier_id, invoice_number, invoice_date'
    )
    .eq('tenant_id', ctx.tenantId)
    .eq('id', input.changeId)
    .maybeSingle()
  if (error || !ch) return { ok: false, message: 'A javaslat nem található.' }
  if (ch.status !== 'pending' && ch.status !== 'suspect') {
    return { ok: false, message: 'Ez a sor már nincs döntésre várva.' }
  }
  if (ch.material_kind !== 'sheet') {
    return { ok: false, message: 'v1: csak táblás anyag frissíthető.' }
  }

  const live = await loadSheetPrices(ctx.supabase, ctx.tenantId, ch.material_id as string)
  if (!live) return { ok: false, message: 'Az anyag nem található.' }
  if (
    ch.base_price != null &&
    live.purchase_price_net != null &&
    Math.round(Number(ch.base_price)) !== Math.round(live.purchase_price_net)
  ) {
    return {
      ok: false,
      message:
        'A törzsár közben megváltozott. Frissítsd az oldalt, és nézd meg újra a sort.'
    }
  }

  const r = await applySheetPriceChange(ctx.supabase, {
    tenantId: ctx.tenantId,
    changeId: ch.id as string,
    materialId: ch.material_id as string,
    newPrice: Number(ch.price_per_unit),
    priceUnit: ch.price_unit as 'ft_m2' | 'ft_m',
    recalcSell: true,
    userId: ctx.user.id,
    supplierId: (ch.supplier_id as string) ?? null,
    invoiceNumber: (ch.invoice_number as string) ?? null,
    invoiceDate: (ch.invoice_date as string) ?? null
  })
  revalidate()
  if (!r.ok) return r
  return {
    ok: true,
    message: 'Beszerzési ár frissítve, eladási ár újraszámolva.'
  }
}

export async function dismissPriceChangeAction(
  changeId: string
): Promise<PriceWatchActionResult> {
  const ctx = await requireWriter()
  if (!ctx.ok) return ctx
  const { error } = await ctx.supabase
    .from('price_watch_changes')
    .update({
      status: 'dismissed',
      decided_at: new Date().toISOString(),
      decided_by: ctx.user.id,
      updated_at: new Date().toISOString()
    })
    .eq('tenant_id', ctx.tenantId)
    .eq('id', changeId)
    .in('status', ['pending', 'suspect'])
  if (error) return { ok: false, message: error.message }
  revalidate()
  return { ok: true, message: 'Rendben, a régi ár marad.' }
}

export async function bulkAcceptPriceChangesAction(
  changeIds: string[]
): Promise<PriceWatchActionResult> {
  const ids = [...new Set(changeIds.filter(Boolean))].slice(0, 50)
  if (!ids.length) return { ok: false, message: 'Nincs kijelölt sor.' }
  let okN = 0
  let lastErr: string | null = null
  for (const id of ids) {
    const r = await acceptPriceChangeAction({ changeId: id })
    if (r.ok) okN += 1
    else lastErr = r.message
  }
  if (okN === 0) return { ok: false, message: lastErr ?? 'Nem sikerült.' }
  return {
    ok: true,
    message:
      okN === ids.length
        ? `${okN} ár frissítve (eladás is újraszámolva).`
        : `${okN} frissítve, ${ids.length - okN} nem (${lastErr}).`
  }
}

export async function bulkDismissPriceChangesAction(
  changeIds: string[]
): Promise<PriceWatchActionResult> {
  const ctx = await requireWriter()
  if (!ctx.ok) return ctx
  const ids = [...new Set(changeIds.filter(Boolean))].slice(0, 50)
  if (!ids.length) return { ok: false, message: 'Nincs kijelölt sor.' }
  const { error, count } = await ctx.supabase
    .from('price_watch_changes')
    .update({
      status: 'dismissed',
      decided_at: new Date().toISOString(),
      decided_by: ctx.user.id,
      updated_at: new Date().toISOString()
    })
    .eq('tenant_id', ctx.tenantId)
    .in('id', ids)
    .in('status', ['pending', 'suspect'])
  if (error) return { ok: false, message: error.message }
  revalidate()
  return { ok: true, message: `${count ?? ids.length} sornál marad a régi ár.` }
}

export async function ignoreUnmappedKeyAction(input: {
  lineId: string
}): Promise<PriceWatchActionResult> {
  const ctx = await requireWriter()
  if (!ctx.ok) return ctx
  const { data: line, error } = await ctx.supabase
    .from('price_watch_lines')
    .select('id, supplier_id, key')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', input.lineId)
    .maybeSingle()
  if (error || !line?.key) return { ok: false, message: 'A sor nem található.' }

  const { error: upErr } = await ctx.supabase.from('price_watch_maps').upsert(
    {
      tenant_id: ctx.tenantId,
      supplier_id: line.supplier_id,
      key: line.key,
      kind: null,
      material_id: null,
      ignored: true,
      created_by: ctx.user.id
    },
    { onConflict: 'tenant_id,supplier_id,key' }
  )
  if (upErr) return { ok: false, message: upErr.message }
  revalidate()
  return { ok: true, message: 'Ezt a tételt ezentúl nem mutatjuk.' }
}

export async function mapLineToSheetAction(input: {
  lineId: string
  materialId: string
}): Promise<PriceWatchActionResult> {
  const ctx = await requireWriter()
  if (!ctx.ok) return ctx

  const { data: line, error } = await ctx.supabase
    .from('price_watch_lines')
    .select(
      'id, supplier_id, key, kind, unit, unit_price_huf, length_mm, width_mm, thickness_mm, decor, invoice_number, invoice_date, description'
    )
    .eq('tenant_id', ctx.tenantId)
    .eq('id', input.lineId)
    .maybeSingle()
  if (error || !line?.key) return { ok: false, message: 'A sor nem található.' }

  const { data: mat, error: matErr } = await ctx.supabase
    .from('sheet_materials')
    .select('id, length_mm, width_mm, thickness_mm, purchase_price_net')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', input.materialId)
    .maybeSingle()
  if (matErr || !mat) return { ok: false, message: 'A táblás anyag nem található.' }

  const { error: mapErr } = await ctx.supabase.from('price_watch_maps').upsert(
    {
      tenant_id: ctx.tenantId,
      supplier_id: line.supplier_id,
      key: line.key,
      kind: 'sheet',
      material_id: input.materialId,
      ignored: false,
      created_by: ctx.user.id
    },
    { onConflict: 'tenant_id,supplier_id,key' }
  )
  if (mapErr) return { ok: false, message: mapErr.message }

  // Soft inbound backfill archiválva — docs/68-soft-keszlet-archived.md

  // Azonnal próbáljunk árjavaslatot a sor alapján
  if (
    line.unit_price_huf != null &&
    line.unit &&
    (line.unit === 'sheet' || line.unit === 'm2')
  ) {
    const converted = convertToMasterPrice({
      kind: 'sheet',
      unit: line.unit,
      unitPriceHuf: Number(line.unit_price_huf),
      material: {
        lengthMm: Number(mat.length_mm),
        widthMm: Number(mat.width_mm)
      }
    })
    if (converted.ok) {
      const base =
        mat.purchase_price_net == null ? null : Number(mat.purchase_price_net)
      const d = deltaPct(base, converted.pricePerUnit)
      if (d == null || Math.abs(d) >= 2) {
        await ctx.supabase
          .from('price_watch_changes')
          .update({ status: 'superseded', updated_at: new Date().toISOString() })
          .eq('tenant_id', ctx.tenantId)
          .eq('material_kind', 'sheet')
          .eq('material_id', input.materialId)
          .eq('supplier_id', line.supplier_id)
          .eq('status', 'pending')

        const suspect = d != null && Math.abs(d) > 30
        await ctx.supabase.from('price_watch_changes').insert({
          tenant_id: ctx.tenantId,
          line_id: line.id,
          supplier_id: line.supplier_id,
          material_kind: 'sheet',
          material_id: input.materialId,
          price_per_unit: converted.pricePerUnit,
          price_unit: converted.priceUnit,
          base_price: base,
          delta_pct: d,
          status: suspect ? 'suspect' : 'pending',
          suspect_reason: suspect
            ? `${d}% — egyszeri kedvezmény vagy elírás lehet.`
            : null,
          invoice_number: line.invoice_number,
          invoice_date: line.invoice_date,
          updated_at: new Date().toISOString()
        })
      }
    }
  }

  revalidate()
  return { ok: true, message: 'Megjegyeztük — legközelebb magától felismeri.' }
}

export async function acceptTipAction(input: {
  lineId: string
  materialId: string
}): Promise<PriceWatchActionResult> {
  return mapLineToSheetAction(input)
}

export async function revertPriceLogAction(
  logId: string
): Promise<PriceWatchActionResult> {
  const ctx = await requireWriter()
  if (!ctx.ok) return ctx
  const r = await revertSheetPriceChange(ctx.supabase, {
    tenantId: ctx.tenantId,
    logId,
    userId: ctx.user.id
  })
  revalidate()
  return r.ok ? { ok: true, message: 'Visszavonva — a régi ár visszaállt.' } : r
}

/** Anyaglap: párosítás mentése (kulcs → ez a táblás anyag). */
export async function upsertSheetMaterialMapAction(input: {
  materialId: string
  supplierId: string
  key: string
}): Promise<PriceWatchActionResult> {
  const ctx = await requireWriter()
  if (!ctx.ok) return ctx
  const key = input.key.trim()
  if (!key) return { ok: false, message: 'Add meg a számlán lévő megnevezést vagy kulcsot.' }

  const { data: mat } = await ctx.supabase
    .from('sheet_materials')
    .select('id')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', input.materialId)
    .maybeSingle()
  if (!mat) return { ok: false, message: 'A táblás anyag nem található.' }

  const { data: sup } = await ctx.supabase
    .from('suppliers')
    .select('id')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', input.supplierId)
    .is('deleted_at', null)
    .maybeSingle()
  if (!sup) return { ok: false, message: 'A beszállító nem található.' }

  const { error } = await ctx.supabase.from('price_watch_maps').upsert(
    {
      tenant_id: ctx.tenantId,
      supplier_id: input.supplierId,
      key,
      kind: 'sheet',
      material_id: input.materialId,
      ignored: false,
      created_by: ctx.user.id
    },
    { onConflict: 'tenant_id,supplier_id,key' }
  )
  if (error) return { ok: false, message: error.message }
  revalidate(input.materialId)
  return { ok: true, message: 'Párosítás mentve.' }
}

/** Anyaglap: párosítás kulcs cseréje (régi törlés + új). */
export async function replaceSheetMaterialMapAction(input: {
  mapId: string
  materialId: string
  newKey: string
}): Promise<PriceWatchActionResult> {
  const ctx = await requireWriter()
  if (!ctx.ok) return ctx
  const newKey = input.newKey.trim()
  if (!newKey) return { ok: false, message: 'Add meg az új kulcsot.' }

  const { data: row } = await ctx.supabase
    .from('price_watch_maps')
    .select('id, supplier_id, material_id')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', input.mapId)
    .maybeSingle()
  if (!row || row.material_id !== input.materialId) {
    return { ok: false, message: 'A párosítás nem található.' }
  }

  const { error: delErr } = await ctx.supabase
    .from('price_watch_maps')
    .delete()
    .eq('tenant_id', ctx.tenantId)
    .eq('id', input.mapId)
  if (delErr) return { ok: false, message: delErr.message }

  const { error } = await ctx.supabase.from('price_watch_maps').upsert(
    {
      tenant_id: ctx.tenantId,
      supplier_id: row.supplier_id,
      key: newKey,
      kind: 'sheet',
      material_id: input.materialId,
      ignored: false,
      created_by: ctx.user.id
    },
    { onConflict: 'tenant_id,supplier_id,key' }
  )
  if (error) return { ok: false, message: error.message }
  revalidate(input.materialId)
  return { ok: true, message: 'Párosítás cserélve.' }
}

export async function deleteSheetMaterialMapAction(input: {
  mapId: string
  materialId: string
}): Promise<PriceWatchActionResult> {
  const ctx = await requireWriter()
  if (!ctx.ok) return ctx
  const { data: row } = await ctx.supabase
    .from('price_watch_maps')
    .select('id, material_id')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', input.mapId)
    .maybeSingle()
  if (!row || row.material_id !== input.materialId) {
    return { ok: false, message: 'A párosítás nem található.' }
  }
  const { error } = await ctx.supabase
    .from('price_watch_maps')
    .delete()
    .eq('tenant_id', ctx.tenantId)
    .eq('id', input.mapId)
  if (error) return { ok: false, message: error.message }
  revalidate(input.materialId)
  return { ok: true, message: 'Párosítás törölve.' }
}

export async function listUnmappedKeysForSupplierAction(
  supplierId: string
): Promise<
  Array<{ key: string; description: string | null; invoiceDate: string | null }>
> {
  const ctx = await requireWriter()
  if (!ctx.ok) return []
  const { listUnmappedKeysForSupplier } = await import(
    '@/lib/price-watch/queries'
  )
  return listUnmappedKeysForSupplier(ctx.supabase, ctx.tenantId, supplierId)
}

/** Typeahead a párosító dialógushoz. */
export async function searchSheetsForMapAction(q: string): Promise<
  Array<{ id: string; name: string; label: string }>
> {
  const ctx = await requireWriter()
  if (!ctx.ok) return []
  const term = q.trim()
  if (term.length < 2) return []
  const { data } = await ctx.supabase
    .from('sheet_materials')
    .select('id, name, machine_code, thickness_mm, length_mm, width_mm')
    .eq('tenant_id', ctx.tenantId)
    .or(`name.ilike.%${term}%,machine_code.ilike.%${term}%`)
    .order('name')
    .limit(25)
  return (data ?? []).map((r) => ({
    id: r.id as string,
    name: String(r.name),
    label: `${r.name}${r.thickness_mm != null ? ` · ${r.thickness_mm} mm` : ''}${
      r.machine_code ? ` · ${r.machine_code}` : ''
    }`
  }))
}

/** Tippek újraszámolása a párosítandó listához (szerver, katalógus). */
export async function loadTipForLineAction(lineId: string): Promise<{
  materialId: string
  name: string
  score: number
  level: 'sure' | 'maybe'
  miss: string[]
} | null> {
  const ctx = await requireWriter()
  if (!ctx.ok) return null
  const { data: line } = await ctx.supabase
    .from('price_watch_lines')
    .select('kind, decor, length_mm, width_mm, thickness_mm')
    .eq('tenant_id', ctx.tenantId)
    .eq('id', lineId)
    .maybeSingle()
  if (!line || line.kind !== 'sheet') return null

  const { data: sheets } = await ctx.supabase
    .from('sheet_materials')
    .select('id, name, machine_code, length_mm, width_mm, thickness_mm')
    .eq('tenant_id', ctx.tenantId)
    .eq('active', true)
    .limit(5000)

  const tip = bestTip(
    {
      kind: 'sheet',
      decor: (line.decor as string) ?? null,
      lengthMm: line.length_mm == null ? null : Number(line.length_mm),
      widthMm: line.width_mm == null ? null : Number(line.width_mm),
      thicknessMm: line.thickness_mm == null ? null : Number(line.thickness_mm)
    },
    (sheets ?? []).map((s) => ({
      kind: 'sheet' as const,
      id: s.id as string,
      name: String(s.name),
      machineCode: (s.machine_code as string) ?? null,
      lengthMm: Number(s.length_mm),
      widthMm: Number(s.width_mm),
      thicknessMm: s.thickness_mm == null ? null : Number(s.thickness_mm)
    }))
  )
  if (!tip || tip.level === 'none') return null
  return {
    materialId: tip.material.id,
    name: tip.material.name,
    score: tip.score,
    level: tip.level,
    miss: tip.miss
  }
}
