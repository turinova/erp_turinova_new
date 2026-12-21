'use server'

import { getSessionUser } from '@/lib/auth/session'
import { getTenantCompany } from '@/lib/company/queries'
import {
  listOptiEdgeMaterials,
  listOptiSheetMaterials
} from '@/lib/opti/queries'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'
import {
  checkPlanEmbed,
  enrichPlanForSave,
  formatGyartasDatum,
  patchPlanGyartasDatum,
  type PlanMunkalapFejlec
} from '@/lib/quotes/cutting-plan-embed'
import { panelsFingerprint } from '@/lib/opti/cutting-plan-hash'
import { elavultTervKiadaskor } from '@/lib/quotes/cutting-plan-elavult'
import { loadCuttingPlanRow } from '@/lib/quotes/cutting-plan-queries'
import {
  loadQuoteBruttoOsszesen,
  loadQuoteMaterialQtyForMunkalap,
  loadQuoteSzolgaltatasokForMunkalap
} from '@/lib/quotes/munkalap-mennyiseg'
import { getQuoteForOptiEdit } from '@/lib/quotes/opti-edit'
import { createClient } from '@/lib/supabase/server'
/**
 * Kiadás / Gyártásba adás előkészítés: munkalap embed a planben.
 * NEM hoz létre kiadás-snapshotot.
 *
 * `deferBarcodeToRpc`: Turinova gyartasba_adas_turinova a tranzakcióban
 * hívja a rendeles_vonalkod-ot — itt ne osszunk kódot (külön commit).
 */
export async function prepareKiadasForPipeline(input: {
  quoteId: string
  machineId: string
  expectedVerzio: number
  gyartasIso?: string | null
  gyartasLabel?: string | null
  deferBarcodeToRpc?: boolean
}): Promise<
  | { ok: true; verzio: number; barcode: string; planId: string }
  | { ok: false; message: string }
> {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return { ok: false, message: 'Nincs bejelentkezve.' }
  }
  if (!user.role || user.role === 'viewer') {
    return { ok: false, message: 'Nincs jog a szabásterv kiadásához.' }
  }
  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, message: 'Adatbázis nem elérhető.' }
  }
  const tenantId = user.tenantId

  const loaded = await loadCuttingPlanRow(
    supabase,
    tenantId,
    input.quoteId,
    input.machineId
  )
  if (!loaded.ok) {
    return { ok: false, message: loaded.message }
  }
  const planRow = loaded.row
  if (planRow.verzio !== input.expectedVerzio) {
    return {
      ok: false,
      message: 'Közben módosították a tervet. Töltsd be újra.'
    }
  }

  const [sheetForFp, machineForFp] = await Promise.all([
    listOptiSheetMaterials(supabase, tenantId),
    supabase
      .from('production_machines')
      .select('name')
      .eq('id', input.machineId)
      .eq('tenant_id', tenantId)
      .maybeSingle()
  ])
  const quoteForFp = await getQuoteForOptiEdit(
    supabase,
    tenantId,
    planRow.quote_id,
    sheetForFp,
    [],
    { loadPanelsWhenLocked: true }
  )
  if (!quoteForFp) {
    return {
      ok: false,
      message: 'A rendelés tételei nem olvashatók a kiadás előtt.'
    }
  }
  const grainByMaterialId: Record<string, boolean> = {}
  for (const s of sheetForFp) grainByMaterialId[s.id] = Boolean(s.grain_direction)
  const gepNev =
    (typeof machineForFp.data?.name === 'string' && machineForFp.data.name.trim()) ||
    planRow.plan.machineName ||
    'gép'
  const elavult = elavultTervKiadaskor(
    planRow.panels_fingerprint,
    panelsFingerprint({ panels: quoteForFp.panels, grainByMaterialId }),
    gepNev
  )
  if (elavult) {
    return { ok: false, message: elavult }
  }

  let barcode = ''
  if (input.deferBarcodeToRpc) {
    // Meglévő kód a planen / quote-on — új R-T-t az RPC oszt.
    barcode = (planRow.plan.munkalap?.vonalkod || '').trim()
    if (!barcode) {
      const { data: quoteRow } = await supabase
        .from('quotes')
        .select('barcode')
        .eq('id', input.quoteId)
        .eq('tenant_id', tenantId)
        .maybeSingle()
      barcode =
        (typeof quoteRow?.barcode === 'string'
          ? quoteRow.barcode.trim()
          : '') || ''
    }
  } else {
    const { data: barcodeRaw, error: bcErr } = await supabase.rpc(
      'rendeles_vonalkod',
      { p_quote_id: input.quoteId }
    )
    if (bcErr) {
      return { ok: false, message: bcErr.message }
    }
    barcode = typeof barcodeRaw === 'string' ? barcodeRaw.trim() : ''
    if (!barcode) {
      return { ok: false, message: 'Nem sikerült vonalkódot kiosztani.' }
    }
  }

  const currentKod = (planRow.plan.munkalap?.vonalkod || '').trim()
  const embed = checkPlanEmbed(planRow.plan)
  const wantGyartas = (input.gyartasIso || '').trim()
  const gyartasAlready =
    (planRow.plan.munkalap?.gyartasIso || '').trim() === wantGyartas
  // defer: vonalkód nélkül is OK, ha csak a gyártás napját írjuk be
  const kodOk =
    input.deferBarcodeToRpc || (barcode !== '' && currentKod === barcode)
  if (embed.ok && kodOk && (!wantGyartas || gyartasAlready)) {
    return {
      ok: true,
      verzio: planRow.verzio,
      barcode,
      planId: planRow.id
    }
  }

  // Embed kész: csak a gyártás napját írjuk a fejlécbe — nincs újra-enrich.
  if (embed.ok && kodOk && wantGyartas && !gyartasAlready) {
    const patchedBase = patchPlanGyartasDatum(
      planRow.plan,
      wantGyartas,
      input.gyartasLabel
    )
    if (patchedBase?.munkalap) {
      const patched: SzabasSavedPlan = {
        ...patchedBase,
        munkalap: {
          ...patchedBase.munkalap,
          vonalkod: barcode || patchedBase.munkalap.vonalkod
        }
      }
      const nextVerzio = planRow.verzio + 1
      const { data, error } = await supabase
        .from('quote_cutting_plans')
        .update({
          plan: patched,
          verzio: nextVerzio,
          updated_at: new Date().toISOString()
        })
        .eq('id', planRow.id)
        .eq('tenant_id', tenantId)
        .eq('verzio', planRow.verzio)
        .select('id, verzio')
      if (error) {
        return { ok: false, message: error.message }
      }
      if (!data?.length) {
        return {
          ok: false,
          message: 'Közben módosították a tervet. Töltsd be újra.'
        }
      }
      return {
        ok: true,
        verzio: nextVerzio,
        barcode,
        planId: planRow.id
      }
    }
  }

  const [sheetMaterials, edgeMaterials, company, anyagMennyiseg, bruttoOsszesen, szolgaltatasok] = await Promise.all([
    listOptiSheetMaterials(supabase, tenantId),
    listOptiEdgeMaterials(supabase, tenantId),
    getTenantCompany(supabase, tenantId).catch(() => null),
    loadQuoteMaterialQtyForMunkalap(supabase, input.quoteId),
    loadQuoteBruttoOsszesen(supabase, input.quoteId),
    loadQuoteSzolgaltatasokForMunkalap(supabase, input.quoteId)
  ])
  if (bruttoOsszesen == null) {
    return { ok: false, message: 'Hiányzik az ajánlat bruttó végösszege.' }
  }
  const quoteEdit = await getQuoteForOptiEdit(
    supabase,
    tenantId,
    planRow.quote_id,
    sheetMaterials,
    edgeMaterials,
    { loadPanelsWhenLocked: true }
  )
  if (!quoteEdit) {
    return {
      ok: false,
      message: 'A rendelés nem olvasható a címkeadat pótlásához.'
    }
  }

  const existing = planRow.plan.munkalap
  const vevo =
    existing?.vevo?.trim() || quoteEdit.customer?.name?.trim() || ''
  if (!vevo) {
    return {
      ok: false,
      message:
        'A tervből hiányzik a munkalap fejléc. Mentsd újra, mielőtt kiadnád.'
    }
  }

  const gyartasIso =
    wantGyartas ||
    existing?.gyartasIso ||
    quoteEdit.production_date ||
    null
  const munkalap: PlanMunkalapFejlec = {
    vevo,
    munka: existing?.munka ?? (quoteEdit.project_name?.trim() || undefined),
    vevoTelefon:
      existing?.vevoTelefon?.trim() ||
      quoteEdit.customer?.mobile?.trim() ||
      undefined,
    vevoEmail:
      existing?.vevoEmail?.trim() ||
      quoteEdit.customer?.email?.trim() ||
      undefined,
    rendeles:
      existing?.rendeles?.trim() ||
      quoteEdit.order_number?.trim() ||
      quoteEdit.quote_number,
    vonalkod: barcode,
    gep: existing?.gep?.trim() || planRow.plan.machineName || '—',
    gyartas:
      (input.gyartasLabel || '').trim() ||
      existing?.gyartas ||
      formatGyartasDatum(gyartasIso),
    gyartasIso,
    elzarok: existing?.elzarok,
    cegNev: existing?.cegNev ?? company?.name ?? undefined,
    bruttoOsszesen,
    ...(szolgaltatasok != null
      ? { szolgaltatasok }
      : existing?.szolgaltatasok != null
        ? { szolgaltatasok: existing.szolgaltatasok }
        : {})
  }

  let enriched: SzabasSavedPlan
  try {
    enriched = enrichPlanForSave({
      plan: planRow.plan,
      panels: quoteEdit.panels,
      sheetMaterials,
      edgeMaterials,
      munkalap,
      anyagMennyiseg
    })
  } catch (e) {
    return {
      ok: false,
      message:
        e instanceof Error
          ? e.message
          : 'A címkeadatok nem álltak össze kiadáshoz.'
    }
  }

  const after = checkPlanEmbed(enriched)
  if (!after.ok) {
    return { ok: false, message: after.message }
  }

  const nextVerzio = planRow.verzio + 1
  const { data, error } = await supabase
    .from('quote_cutting_plans')
    .update({
      plan: enriched,
      verzio: nextVerzio,
      updated_at: new Date().toISOString()
    })
    .eq('id', planRow.id)
    .eq('tenant_id', tenantId)
    .eq('verzio', planRow.verzio)
    .select('id, verzio')
  if (error) {
    return { ok: false, message: error.message }
  }
  if (!data?.length) {
    return {
      ok: false,
      message: 'Közben módosították a tervet. Töltsd be újra.'
    }
  }
  return {
    ok: true,
    verzio: nextVerzio,
    barcode,
    planId: planRow.id
  }
}
