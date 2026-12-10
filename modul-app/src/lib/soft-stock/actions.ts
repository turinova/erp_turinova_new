'use server'

import { revalidatePath } from 'next/cache'

import { getSessionUser } from '@/lib/auth/session'
import {
  getInboundInvoicePreview,
  type InboundInvoicePreview
} from '@/lib/price-watch/invoice-preview'
import {
  PRICE_WATCH_MANUAL_DAYS,
  PRICE_WATCH_PAGE
} from '@/lib/price-watch/types'
import { backfillSoftOptiOut } from '@/lib/soft-stock/apply'
import {
  getSoftMaterialYearSummary,
  listSoftMovementsForMaterial
} from '@/lib/soft-stock/queries'
import type {
  SoftMaterialYearSummary,
  SoftMovementRow
} from '@/lib/soft-stock/types'
import { createClient } from '@/lib/supabase/server'

async function requireSoftReader() {
  const user = await getSessionUser()
  if (!user?.tenantId) return { ok: false as const, message: 'Nincs aktív céged.' }
  if (!user.allowedPages.includes(PRICE_WATCH_PAGE)) {
    return { ok: false as const, message: 'Nincs jogosultságod.' }
  }
  const supabase = await createClient()
  if (!supabase) return { ok: false as const, message: 'Az adatbázis nem elérhető.' }
  return { ok: true as const, tenantId: user.tenantId, supabase, user }
}

export async function getSoftMaterialYearSummaryAction(input: {
  sheetMaterialId: string
  year: number
}): Promise<
  | { ok: true; summary: SoftMaterialYearSummary }
  | { ok: false; message: string }
> {
  const ctx = await requireSoftReader()
  if (!ctx.ok) return ctx
  const id = String(input.sheetMaterialId ?? '').trim()
  const year = Number(input.year)
  if (!id) return { ok: false, message: 'Hiányzik az anyag.' }
  if (!Number.isInteger(year) || year < 2020 || year > 2100) {
    return { ok: false, message: 'Érvénytelen év.' }
  }
  try {
    const summary = await getSoftMaterialYearSummary(
      ctx.supabase,
      ctx.tenantId,
      id,
      year
    )
    return { ok: true, summary }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Betöltés sikertelen.'
    }
  }
}

export async function listSoftMovementsForMaterialAction(input: {
  sheetMaterialId: string
  year: number
  page?: number
  direction?: 'in' | 'out' | 'all'
}): Promise<
  | { ok: true; rows: SoftMovementRow[]; total: number }
  | { ok: false; message: string }
> {
  const ctx = await requireSoftReader()
  if (!ctx.ok) return ctx
  const id = String(input.sheetMaterialId ?? '').trim()
  const year = Number(input.year)
  const page = Math.max(1, Number(input.page) || 1)
  const direction =
    input.direction === 'in' || input.direction === 'out'
      ? input.direction
      : 'all'
  if (!id) return { ok: false, message: 'Hiányzik az anyag.' }
  if (!Number.isInteger(year) || year < 2020 || year > 2100) {
    return { ok: false, message: 'Érvénytelen év.' }
  }
  try {
    const res = await listSoftMovementsForMaterial(
      ctx.supabase,
      ctx.tenantId,
      id,
      { year, page, direction }
    )
    return { ok: true, rows: res.rows, total: res.total }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Betöltés sikertelen.'
    }
  }
}

/** Soft ledger: számla szám → teljes bejövő számlakép (NAV cache). */
export async function getInboundInvoicePreviewAction(input: {
  invoiceNumber: string
  supplierId?: string | null
  highlightHints?: string[]
}): Promise<
  | { ok: true; preview: InboundInvoicePreview }
  | { ok: false; message: string }
> {
  const ctx = await requireSoftReader()
  if (!ctx.ok) return ctx
  const invoiceNumber = String(input.invoiceNumber ?? '').trim()
  if (!invoiceNumber) return { ok: false, message: 'Hiányzik a számlaszám.' }
  try {
    const preview = await getInboundInvoicePreview(
      ctx.supabase,
      ctx.tenantId,
      {
        invoiceNumber,
        supplierId: input.supplierId ?? null,
        highlightHints: input.highlightHints
      }
    )
    if (!preview) {
      return {
        ok: false,
        message: 'Ehhez a számlához még nincs elég adat a megjelenítéshez.'
      }
    }
    return { ok: true, preview }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Betöltés sikertelen.'
    }
  }
}

/**
 * Soft OUT backfill az Ár figyelő manuális ablakára (~90 nap):
 * kész / átadott megrendelések → opti_order OUT (idempotens).
 */
export async function backfillSoftOptiOutAction(): Promise<
  | {
      ok: true
      message: string
      quotes: number
      applied: number
      skipped: number
      failed: number
    }
  | { ok: false; message: string }
> {
  const ctx = await requireSoftReader()
  if (!ctx.ok) return ctx
  try {
    const res = await backfillSoftOptiOut(ctx.supabase, {
      tenantId: ctx.tenantId,
      daysBack: PRICE_WATCH_MANUAL_DAYS,
      createdBy: ctx.user.id,
      limit: 500
    })
    revalidatePath('/ar-figyelo')
    const parts: string[] = []
    if (res.applied > 0) {
      parts.push(
        `${res.applied} új soft kiment ${res.quotes} megrendelésből`
      )
    } else if (res.quotes === 0) {
      parts.push(
        `Nincs kész megrendelés az utolsó ~${PRICE_WATCH_MANUAL_DAYS} napban`
      )
    } else {
      parts.push(`Soft kiment már megvolt (${res.skipped} megrendelés)`)
    }
    if (res.timestampsFixed > 0) {
      parts.push(`${res.timestampsFixed} dátum a kész napra igazítva`)
    }
    return {
      ok: true,
      quotes: res.quotes,
      applied: res.applied,
      skipped: res.skipped,
      failed: res.failed,
      message: `${parts.join('. ')}.`
    }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Backfill sikertelen.'
    }
  }
}
