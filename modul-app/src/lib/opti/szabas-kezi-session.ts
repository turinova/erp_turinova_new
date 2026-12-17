/**
 * Kézi szerkesztés munkamenet-tároló (sessionStorage).
 * Oldalfrissítést túléli, lapbezárást nem. DB-be nem ír.
 */

import { MOTOR_VERZIO } from '@/lib/opti/engine/savos-adapter'
import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import type { AnyagTerv } from '@/lib/opti/engine/szabasterkep'

export type KeziSessionPayload = {
  motorVerzio: string
  /** Optimalizált alap lenyomata (hossz + hash). */
  alap: string
  terv: AnyagTerv
  /** Szálegybefutó / összetartozó darabok. */
  csoportok?: Csoport[]
}

export function keziSessionKey(
  quoteId: string,
  materialId: string,
  machineId: string
): string {
  return `szabasterkep:${quoteId}:${materialId}:${machineId}`
}

/** Egyszerű lenyomat: JSON hossz + hash. */
export function alapFingerprint(terv: AnyagTerv): string {
  const s = JSON.stringify(terv)
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `${s.length}:${(h >>> 0).toString(16)}`
}

export function saveKeziSession(
  quoteId: string,
  materialId: string,
  machineId: string,
  alap: AnyagTerv,
  terv: AnyagTerv,
  csoportok: Csoport[] = []
): void {
  if (typeof window === 'undefined') return
  try {
    const payload: KeziSessionPayload = {
      motorVerzio: MOTOR_VERZIO,
      alap: alapFingerprint(alap),
      terv,
      csoportok
    }
    window.sessionStorage.setItem(
      keziSessionKey(quoteId, materialId, machineId),
      JSON.stringify(payload)
    )
  } catch {
    /* quota / private mode */
  }
}

export type KeziSessionLoad = {
  terv: AnyagTerv
  csoportok: Csoport[]
}

export function loadKeziSession(
  quoteId: string,
  materialId: string,
  machineId: string,
  expectedAlap: AnyagTerv
): KeziSessionLoad | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(
      keziSessionKey(quoteId, materialId, machineId)
    )
    if (!raw) return null
    const data = JSON.parse(raw) as KeziSessionPayload
    if (data.motorVerzio !== MOTOR_VERZIO) {
      clearKeziSession(quoteId, materialId, machineId)
      return null
    }
    if (data.alap !== alapFingerprint(expectedAlap)) {
      clearKeziSession(quoteId, materialId, machineId)
      return null
    }
    if (!data.terv || !Array.isArray(data.terv.tablak)) return null
    return {
      terv: data.terv,
      csoportok: Array.isArray(data.csoportok) ? data.csoportok : []
    }
  } catch {
    return null
  }
}

export function clearKeziSession(
  quoteId: string,
  materialId: string,
  machineId: string
): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(
      keziSessionKey(quoteId, materialId, machineId)
    )
  } catch {
    /* ignore */
  }
}

export function clearAllKeziSessionsForQuote(quoteId: string): void {
  if (typeof window === 'undefined') return
  try {
    const prefix = `szabasterkep:${quoteId}:`
    const keys: string[] = []
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i)
      if (k?.startsWith(prefix)) keys.push(k)
    }
    for (const k of keys) window.sessionStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}

export type HydrateKeziResult<TMat extends { material_id: string }> = {
  materials: TMat[]
  anyagById: Record<string, AnyagTerv>
  csoportokById: Record<string, Csoport[]>
  edited: Record<string, boolean>
}

/** Visszaolvassa a kézi terveket; syncFn frissíti az anyag plan sort. */
export function hydrateKeziMaterials<
  TMat extends { material_id: string }
>(
  quoteId: string,
  machineId: string,
  materials: TMat[],
  alapOf: (m: TMat) => AnyagTerv,
  syncFn: (m: TMat, terv: AnyagTerv) => TMat
): HydrateKeziResult<TMat> {
  const anyagById: Record<string, AnyagTerv> = {}
  const csoportokById: Record<string, Csoport[]> = {}
  const edited: Record<string, boolean> = {}
  const next = materials.map((mat) => {
    const alap = alapOf(mat)
    const restored = loadKeziSession(
      quoteId,
      mat.material_id,
      machineId,
      alap
    )
    if (!restored) return mat
    if (alapFingerprint(restored.terv) === alapFingerprint(alap)) return mat
    anyagById[mat.material_id] = restored.terv
    csoportokById[mat.material_id] = restored.csoportok
    edited[mat.material_id] = true
    return syncFn(mat, restored.terv)
  })
  return { materials: next, anyagById, csoportokById, edited }
}
