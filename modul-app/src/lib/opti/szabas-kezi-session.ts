/**
 * Kézi szerkesztés munkamenet-tároló (sessionStorage).
 * Oldalfrissítést túléli, lapbezárást nem. DB-be nem ír.
 */

import { MOTOR_VERZIO } from '@/lib/opti/engine/savos-adapter'
import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import type { AnyagTerv } from '@/lib/opti/engine/szabasterkep'
import type { DarabAdat } from '@/lib/opti/engine/savos-kimenet'
import { tervAlairas } from '@/lib/opti/engine/terv-alairas'

export type KeziSessionPayload = {
  motorVerzio: string
  /** Mentett (tiszta) terv aláírása — ha eltér, a piszkozat érvénytelen. */
  mentettAlairas: string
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

/** Mentett állapot aláírása (táblák + csoportok + címke). */
export function mentettAlairasFrom(
  terv: AnyagTerv,
  csoportok: Csoport[] = [],
  adat?: Record<string, DarabAdat>
): string {
  return tervAlairas(terv.tablak, csoportok, adat)
}

export function saveKeziSession(
  quoteId: string,
  materialId: string,
  machineId: string,
  mentettAlairas: string,
  terv: AnyagTerv,
  csoportok: Csoport[] = []
): void {
  if (typeof window === 'undefined') return
  try {
    const payload: KeziSessionPayload = {
      motorVerzio: MOTOR_VERZIO,
      mentettAlairas,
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
  expectedMentettAlairas: string
): KeziSessionLoad | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(
      keziSessionKey(quoteId, materialId, machineId)
    )
    if (!raw) return null
    const data = JSON.parse(raw) as KeziSessionPayload & { alap?: string }
    if (data.motorVerzio !== MOTOR_VERZIO) {
      clearKeziSession(quoteId, materialId, machineId)
      return null
    }
    const stored =
      data.mentettAlairas ??
      // Régi session kulcs (alap fingerprint) — érvénytelenítsük
      data.alap
    if (!stored || stored !== expectedMentettAlairas) {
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
}

type HydrateMat = {
  material_id: string
  adat?: Record<string, DarabAdat>
}

/** Visszaolvassa a kézi terveket; syncFn frissíti az anyag plan sort. */
export function hydrateKeziMaterials<TMat extends HydrateMat>(
  quoteId: string,
  machineId: string,
  materials: TMat[],
  mentettOf: (m: TMat) => { terv: AnyagTerv; csoportok: Csoport[] },
  syncFn: (m: TMat, terv: AnyagTerv) => TMat
): HydrateKeziResult<TMat> {
  const anyagById: Record<string, AnyagTerv> = {}
  const csoportokById: Record<string, Csoport[]> = {}
  const next = materials.map((mat) => {
    const mentett = mentettOf(mat)
    const expected = mentettAlairasFrom(
      mentett.terv,
      mentett.csoportok,
      mat.adat
    )
    const restored = loadKeziSession(
      quoteId,
      mat.material_id,
      machineId,
      expected
    )
    if (!restored) return mat
    if (
      mentettAlairasFrom(restored.terv, restored.csoportok, mat.adat) ===
      expected
    ) {
      clearKeziSession(quoteId, mat.material_id, machineId)
      return mat
    }
    anyagById[mat.material_id] = restored.terv
    csoportokById[mat.material_id] = restored.csoportok
    return syncFn(mat, restored.terv)
  })
  return { materials: next, anyagById, csoportokById }
}

/** @deprecated Használd mentettAlairasFrom / tervAlairas. */
export function alapFingerprint(terv: AnyagTerv): string {
  return mentettAlairasFrom(terv, [])
}
