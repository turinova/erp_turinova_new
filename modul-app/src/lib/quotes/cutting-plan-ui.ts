/**
 * Szabástérkép mentés UI — üzenetek és tiltások (4. kör előtt kiadás nélkül).
 */

import {
  budapestTodayYmd,
  budapestYesterdayYmd,
  toBudapestYmdFromIso
} from '@/lib/home/date'
import { planMaterialTervHibak } from '@/lib/opti/szabas-plan'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'

/** Kiadás időbélyeg: ma 14:32 · tegnap 09:10 · márc. 12. 16:02 · 2025. 12. 03. */
export function formatKiadasRelative(iso: string): string {
  try {
    const ymd = toBudapestYmdFromIso(iso)
    const time = new Intl.DateTimeFormat('hu-HU', {
      timeZone: 'Europe/Budapest',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso))
    if (ymd === budapestTodayYmd()) return `ma ${time}`
    if (ymd === budapestYesterdayYmd()) return `tegnap ${time}`
    const thisYear = budapestTodayYmd().slice(0, 4)
    const day = new Intl.DateTimeFormat('hu-HU', {
      timeZone: 'Europe/Budapest',
      year: ymd.slice(0, 4) === thisYear ? undefined : 'numeric',
      month: 'short',
      day: 'numeric'
    }).format(new Date(iso))
    return `${day} ${time}`
  } catch {
    return iso
  }
}

export const KIADAS_HAMAROSAN =
  'Mentve. A kiadás hamarosan elérhető.'
export const PANELS_STALE_MSG =
  'A tételek változtak, optimalizáld újra'
export const CONFLICT_MSG =
  'Közben módosították. Töltsd be újra.'
/** Draft / nem menthető státusz — szabás előnézet, DB nélkül. */
export const PREVIEW_STATUS_MSG =
  'Előnézet — mentés megrendelés után'

const SAVEABLE = new Set(['ordered', 'in_production'])

/** DB mentés / kiadás csak ordered + in_production. */
export function canPersistCuttingPlan(quoteStatus: string): boolean {
  return SAVEABLE.has(quoteStatus)
}

/**
 * Manual mentés: panelsStale blokkol.
 * Optimize-utáni mentés: a friss opti a current panelsre készült → stale nem érvényes.
 */
export function panelsStaleBlocksSave(
  source: 'optimize' | 'manual',
  panelsStale: boolean
): boolean {
  return source === 'manual' && panelsStale
}

/** Mentés tiltás oka, vagy null ha menthető (figyelmeztetés confirmmal mehet). */
export function describeSaveBlock(input: {
  quoteStatus: string
  plan: SzabasSavedPlan | null
  panelsStale: boolean
}): string | null {
  if (input.panelsStale) return PANELS_STALE_MSG
  if (!SAVEABLE.has(input.quoteStatus)) {
    return PREVIEW_STATUS_MSG
  }
  if (!input.plan?.materials.length) return 'Nincs menthető terv.'
  const waiting: string[] = []
  const hibak: string[] = []
  for (const mat of input.plan.materials) {
    const n =
      (mat.result.unplaced?.length ?? 0) ||
      mat.result.metrics.unplaced_count ||
      0
    if (n > 0) {
      waiting.push(`${mat.material_name}: ${n} db`)
    }
    for (const h of planMaterialTervHibak(input.plan, mat.material_id).filter(
      (x) => x.suly === 'hiba'
    )) {
      hibak.push(`${mat.material_name} · ${h.tabla}. tábla: ${h.szoveg}`)
    }
  }
  if (waiting.length) {
    return `Várakozó / kimaradt darab — nem menthető (${waiting.join('; ')}).`
  }
  if (hibak.length) {
    return `Tervhiba — nem menthető. ${hibak.slice(0, 3).join(' · ')}`
  }
  return null
}

export function describeExportBlock(input: {
  kiadas: number
  dirty: boolean
  panelsStale: boolean
  saveError: string | null
}): string | null {
  if (input.panelsStale) return PANELS_STALE_MSG
  if (input.saveError) return input.saveError
  if (input.dirty) return 'Nem mentett módosítás — előbb mentsd.'
  if (input.kiadas < 1) return KIADAS_HAMAROSAN
  return null
}
