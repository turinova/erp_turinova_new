import { CSIK_ALAP, type CsikBeallitas } from '@/lib/opti/engine/csikok'

/** Cégenkénti műhelyszabályok (keskeny darab). */
export type WorkshopSettings = {
  elzartRahagyas: boolean
  minElzart: number
  nyersRahagyas: boolean
  minNyers: number
  osszevonas: boolean
  hasitas: number
}

export const WORKSHOP_SETTINGS_DEFAULT: WorkshopSettings = {
  elzartRahagyas: true,
  minElzart: CSIK_ALAP.minElzart,
  nyersRahagyas: true,
  minNyers: CSIK_ALAP.minNyers,
  osszevonas: true,
  hasitas: CSIK_ALAP.hasitas
}

export const WORKSHOP_RANGES = {
  minElzart: { min: 60, max: 300 },
  minNyers: { min: 40, max: 300 },
  hasitas: { min: 0, max: 50 }
} as const

export function workshopToCsikok(s: WorkshopSettings): CsikBeallitas {
  return {
    minElzart: s.minElzart,
    minNyers: s.minNyers,
    hasitas: s.hasitas,
    elzartRahagyas: s.elzartRahagyas,
    nyersRahagyas: s.nyersRahagyas,
    osszevonas: s.osszevonas
  }
}

function inRange(
  n: number,
  r: { readonly min: number; readonly max: number }
): boolean {
  return Number.isFinite(n) && n >= r.min && n <= r.max
}

export function validateWorkshopSettings(
  s: WorkshopSettings
): Record<string, string> {
  const e: Record<string, string> = {}
  if (!inRange(s.minElzart, WORKSHOP_RANGES.minElzart)) {
    e.minElzart = `Élzárt min.: ${WORKSHOP_RANGES.minElzart.min}–${WORKSHOP_RANGES.minElzart.max} mm.`
  }
  if (!inRange(s.minNyers, WORKSHOP_RANGES.minNyers)) {
    e.minNyers = `Nyers min.: ${WORKSHOP_RANGES.minNyers.min}–${WORKSHOP_RANGES.minNyers.max} mm.`
  }
  if (!inRange(s.hasitas, WORKSHOP_RANGES.hasitas)) {
    e.hasitas = `Hasítás: ${WORKSHOP_RANGES.hasitas.min}–${WORKSHOP_RANGES.hasitas.max} mm.`
  }
  return e
}
