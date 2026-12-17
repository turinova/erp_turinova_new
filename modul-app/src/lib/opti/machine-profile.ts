/**
 * Vágógép profil — cut_controller (sigma | gabbiani) alapján.
 * NULL cut_controller = kézi gép: nincs gépfájl-profil.
 * Szerkeszthető: cut_settings. Fix: forgatasMm/alloMm/idoMs/hasitas.
 */

import {
  CSIK_ALAP,
  type CsikBeallitas
} from '@/lib/opti/engine/csikok'

export type CutMachineKind = 'gabbiani' | 'sigma'

export type TablaAllas = 'fekvo' | 'allo' | 'vegyes'

/** UI / mentés: csak vegyes | fekvo. */
export type CutProfileAllas = 'vegyes' | 'fekvo'

export type CutMachineProfile = {
  kind: CutMachineKind
  kerfMm: number
  trimMm: number
  jobbSzelezesMm: number
  kisSzelezesMm: number
  vVagas: true
  exportFormat: 'gabbiani' | 'sigma'
  csikok: CsikBeallitas
  maxForgatas: number
  maxForgatasTablaert: number
  maxUjraVagas: number
  maxSavMag: number
  maxProgramSor: number
  forgatasMm: number
  allas: TablaAllas
  alloMm: number
  eltehetoRovidMm: number
  eltehetoHosszuMm: number
}

export const CUT_PROFILE_FIXED = {
  forgatasMm: 40,
  alloMm: 40,
  idoMs: 1000,
  hasitas: 10
} as const

export const CUT_PROFILE_RANGES = {
  kerfMm: { min: 2, max: 8 },
  trimMm: { min: 5, max: 50 },
  maxForgatas: { min: 0, max: 10 },
  maxUjraVagas: { min: 300, max: 3000 },
  maxSavMag: { min: 500, max: 2200 },
  maxProgramSor: { min: 20, max: 100 },
  /** Eltehető maradék rövid oldala (mm). */
  eltehetoRovidMm: { min: 100, max: 500 },
  /** Eltehető maradék hosszú oldala (mm). */
  eltehetoHosszuMm: { min: 200, max: 1500 }
} as const

/** Gép cut_settings — keskeny-szabályok a céges Műhelyszabályokon. */
export type CutSettingsEditable = {
  kerfMm: number
  trimMm: number
  maxForgatas: number
  allas: CutProfileAllas
  maxUjraVagas: number
  maxSavMag: number
  maxProgramSor: number
  eltehetoRovidMm: number
  eltehetoHosszuMm: number
}

const SAVOS_LIMITS = {
  maxForgatas: 3,
  maxForgatasTablaert: 3,
  maxUjraVagas: 1500,
  maxSavMag: 2070,
  maxProgramSor: 100,
  forgatasMm: CUT_PROFILE_FIXED.forgatasMm,
  allas: 'vegyes' as const,
  alloMm: CUT_PROFILE_FIXED.alloMm
}

export const CUT_MACHINE_PROFILES: Record<CutMachineKind, CutMachineProfile> = {
  gabbiani: {
    kind: 'gabbiani',
    kerfMm: 5,
    trimMm: 20,
    jobbSzelezesMm: 10,
    kisSzelezesMm: 10,
    vVagas: true,
    exportFormat: 'gabbiani',
    csikok: { ...CSIK_ALAP, hasitas: CUT_PROFILE_FIXED.hasitas },
    ...SAVOS_LIMITS,
    eltehetoRovidMm: 250,
    eltehetoHosszuMm: 600
  },
  sigma: {
    kind: 'sigma',
    kerfMm: 4.4,
    trimMm: 20,
    jobbSzelezesMm: 10,
    kisSzelezesMm: 10,
    vVagas: true,
    exportFormat: 'sigma',
    csikok: { ...CSIK_ALAP, hasitas: CUT_PROFILE_FIXED.hasitas },
    ...SAVOS_LIMITS,
    eltehetoRovidMm: 250,
    eltehetoHosszuMm: 600
  }
}

export type CutMachineRef = {
  id: string
  name: string
  /** DB: sigma | gabbiani | null (kézi). */
  cut_controller?: CutMachineKind | null
}

/** cut_controller → kind. Név/ID fallback nincs. */
export function parseCutController(
  raw: unknown
): CutMachineKind | null {
  return raw === 'sigma' || raw === 'gabbiani' ? raw : null
}

export function detectCutMachineKind(
  machine: CutMachineRef
): CutMachineKind | null {
  return parseCutController(machine.cut_controller)
}

/** Gépfájl csak ha van vezérlés. */
export function canExportMachineFiles(machine: CutMachineRef): boolean {
  return detectCutMachineKind(machine) != null
}

export function defaultEditableSettings(
  kind: CutMachineKind
): CutSettingsEditable {
  const p = CUT_MACHINE_PROFILES[kind]
  return {
    kerfMm: p.kerfMm,
    trimMm: p.trimMm,
    maxForgatas: p.maxForgatas,
    allas: p.allas === 'fekvo' ? 'fekvo' : 'vegyes',
    maxUjraVagas: p.maxUjraVagas,
    maxSavMag: p.maxSavMag,
    maxProgramSor: p.maxProgramSor,
    eltehetoRovidMm: p.eltehetoRovidMm,
    eltehetoHosszuMm: p.eltehetoHosszuMm
  }
}

/** Canvas / címke: eltehető maradék küszöb a profilból. */
export function eltehetoMinFromProfile(profile: {
  eltehetoRovidMm: number
  eltehetoHosszuMm: number
}): { rovid: number; hosszu: number } {
  return { rovid: profile.eltehetoRovidMm, hosszu: profile.eltehetoHosszuMm }
}

function inRange(
  n: number,
  r: { readonly min: number; readonly max: number }
): boolean {
  return Number.isFinite(n) && n >= r.min && n <= r.max
}

export function validateCutSettingsEditable(
  s: CutSettingsEditable
): Record<string, string> {
  const e: Record<string, string> = {}
  if (!inRange(s.kerfMm, CUT_PROFILE_RANGES.kerfMm)) {
    e.kerfMm = `Fűrészlap: ${CUT_PROFILE_RANGES.kerfMm.min}–${CUT_PROFILE_RANGES.kerfMm.max} mm.`
  }
  if (!inRange(s.trimMm, CUT_PROFILE_RANGES.trimMm)) {
    e.trimMm = `Szélezés: ${CUT_PROFILE_RANGES.trimMm.min}–${CUT_PROFILE_RANGES.trimMm.max} mm (0 csak a szabásterven).`
  }
  if (!inRange(s.maxForgatas, CUT_PROFILE_RANGES.maxForgatas)) {
    e.maxForgatas = `Forgatás: ${CUT_PROFILE_RANGES.maxForgatas.min}–${CUT_PROFILE_RANGES.maxForgatas.max}.`
  }
  if (s.allas !== 'vegyes' && s.allas !== 'fekvo') {
    e.allas = 'Táblaállás: Vegyes vagy Csak fekvő.'
  }
  if (!inRange(s.maxUjraVagas, CUT_PROFILE_RANGES.maxUjraVagas)) {
    e.maxUjraVagas = `Újravágás: ${CUT_PROFILE_RANGES.maxUjraVagas.min}–${CUT_PROFILE_RANGES.maxUjraVagas.max}.`
  }
  if (!inRange(s.maxSavMag, CUT_PROFILE_RANGES.maxSavMag)) {
    e.maxSavMag = `Sávmag: ${CUT_PROFILE_RANGES.maxSavMag.min}–${CUT_PROFILE_RANGES.maxSavMag.max}.`
  }
  if (!inRange(s.maxProgramSor, CUT_PROFILE_RANGES.maxProgramSor)) {
    e.maxProgramSor = `Programsor: ${CUT_PROFILE_RANGES.maxProgramSor.min}–${CUT_PROFILE_RANGES.maxProgramSor.max}.`
  }
  if (!inRange(s.eltehetoRovidMm, CUT_PROFILE_RANGES.eltehetoRovidMm)) {
    e.eltehetoRovidMm = `Eltehető rövid: ${CUT_PROFILE_RANGES.eltehetoRovidMm.min}–${CUT_PROFILE_RANGES.eltehetoRovidMm.max} mm.`
  }
  if (!inRange(s.eltehetoHosszuMm, CUT_PROFILE_RANGES.eltehetoHosszuMm)) {
    e.eltehetoHosszuMm = `Eltehető hosszú: ${CUT_PROFILE_RANGES.eltehetoHosszuMm.min}–${CUT_PROFILE_RANGES.eltehetoHosszuMm.max} mm.`
  }
  if (
    Number.isFinite(s.eltehetoRovidMm) &&
    Number.isFinite(s.eltehetoHosszuMm) &&
    s.eltehetoRovidMm > s.eltehetoHosszuMm
  ) {
    e.eltehetoHosszuMm = 'A hosszú oldal legyen legalább a rövid oldal.'
  }
  return e
}

export function profileFromEditable(
  kind: CutMachineKind,
  s: CutSettingsEditable
): CutMachineProfile {
  const base = CUT_MACHINE_PROFILES[kind]
  const maxF = s.maxForgatas
  return {
    ...base,
    kerfMm: s.kerfMm,
    trimMm: s.trimMm,
    maxForgatas: maxF,
    maxForgatasTablaert: maxF,
    allas: s.allas,
    maxUjraVagas: s.maxUjraVagas,
    maxSavMag: s.maxSavMag,
    maxProgramSor: s.maxProgramSor,
    forgatasMm: CUT_PROFILE_FIXED.forgatasMm,
    alloMm: CUT_PROFILE_FIXED.alloMm,
    csikok: { ...CSIK_ALAP, hasitas: CUT_PROFILE_FIXED.hasitas },
    eltehetoRovidMm: s.eltehetoRovidMm,
    eltehetoHosszuMm: s.eltehetoHosszuMm,
    vVagas: true
  }
}

export function editableFromProfile(
  profile: CutMachineProfile
): CutSettingsEditable {
  return {
    kerfMm: profile.kerfMm,
    trimMm: profile.trimMm,
    maxForgatas: profile.maxForgatas,
    allas: profile.allas === 'fekvo' ? 'fekvo' : 'vegyes',
    maxUjraVagas: profile.maxUjraVagas,
    maxSavMag: profile.maxSavMag,
    maxProgramSor: profile.maxProgramSor,
    eltehetoRovidMm: profile.eltehetoRovidMm,
    eltehetoHosszuMm: profile.eltehetoHosszuMm
  }
}

export function parseCutSettingsJson(
  raw: unknown
): Partial<CutSettingsEditable> | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const num = (v: unknown) =>
    v === null || v === undefined || v === '' || !Number.isFinite(Number(v))
      ? undefined
      : Number(v)
  const out: Partial<CutSettingsEditable> = {}
  const kerf = num(o.kerfMm ?? o.furesz)
  const trim = num(o.trimMm ?? o.szelezes)
  const maxF = num(o.maxForgatas)
  const maxU = num(o.maxUjraVagas)
  const maxS = num(o.maxSavMag)
  const maxP = num(o.maxProgramSor)
  const elR = num(o.eltehetoRovidMm ?? o.maradekRovidMm)
  const elH = num(o.eltehetoHosszuMm ?? o.maradekHosszuMm)
  if (kerf !== undefined) out.kerfMm = kerf
  if (trim !== undefined) out.trimMm = trim
  if (maxF !== undefined) out.maxForgatas = maxF
  if (maxU !== undefined) out.maxUjraVagas = maxU
  if (maxS !== undefined) out.maxSavMag = maxS
  if (maxP !== undefined) out.maxProgramSor = maxP
  if (elR !== undefined) out.eltehetoRovidMm = elR
  if (elH !== undefined) out.eltehetoHosszuMm = elH
  if (o.allas === 'fekvo' || o.allas === 'vegyes') out.allas = o.allas
  // minElzart / minNyers / hasitas: céges Műhelyszabályok — gép JSON-ból nem.
  return Object.keys(out).length ? out : null
}

export function editableToJson(s: CutSettingsEditable): CutSettingsEditable {
  return { ...s }
}

export function migrateCutMachineProfile(
  profile: CutMachineProfile
): CutMachineProfile {
  const base = CUT_MACHINE_PROFILES[profile.kind] ?? CUT_MACHINE_PROFILES.gabbiani
  const maxFRaw = profile.maxForgatas ?? base.maxForgatas
  const maxTRaw = profile.maxForgatasTablaert ?? maxFRaw
  const maxF = maxFRaw === 6 ? 3 : maxFRaw
  const maxT = maxTRaw === 6 ? 3 : maxTRaw
  return {
    ...base,
    ...profile,
    kerfMm: profile.kerfMm || base.kerfMm,
    trimMm: profile.trimMm || base.trimMm,
    jobbSzelezesMm: profile.jobbSzelezesMm ?? base.jobbSzelezesMm,
    kisSzelezesMm: profile.kisSzelezesMm ?? base.kisSzelezesMm,
    maxForgatas: maxF,
    maxForgatasTablaert: maxT,
    maxUjraVagas: profile.maxUjraVagas ?? base.maxUjraVagas,
    maxSavMag: profile.maxSavMag ?? base.maxSavMag,
    maxProgramSor: profile.maxProgramSor ?? base.maxProgramSor,
    forgatasMm: CUT_PROFILE_FIXED.forgatasMm,
    alloMm: CUT_PROFILE_FIXED.alloMm,
    allas:
      profile.allas === 'fekvo' || profile.allas === 'allo'
        ? profile.allas
        : 'vegyes',
    csikok: profile.csikok
      ? {
          ...profile.csikok,
          hasitas:
            profile.csikok.hasitas ?? CUT_PROFILE_FIXED.hasitas
        }
      : { ...CSIK_ALAP, hasitas: CUT_PROFILE_FIXED.hasitas },
    vVagas: true,
    exportFormat: profile.exportFormat ?? base.exportFormat,
    eltehetoRovidMm: profile.eltehetoRovidMm ?? base.eltehetoRovidMm,
    eltehetoHosszuMm: profile.eltehetoHosszuMm ?? base.eltehetoHosszuMm
  }
}

/**
 * Profil a cut_controller + cut_settings alapján.
 * Kézi gép (üres vezérlés): null — gépfájl nincs; a szabástérkép gépválasztója
 * csak Sigma/Gabbiani gépeket listáz (mint eddig).
 */
export function resolveCutMachineProfile(
  machine: CutMachineRef,
  cutSettings?: unknown,
  /** Céges műhelyszabályok — felülírja a profil csikok mezőjét. */
  workshopCsikok?: CsikBeallitas | null
): CutMachineProfile | null {
  const kind = detectCutMachineKind(machine)
  if (!kind) return null
  const settings = cutSettings ?? (machine as { cut_settings?: unknown }).cut_settings
  const base = CUT_MACHINE_PROFILES[kind]
  const partial = parseCutSettingsJson(settings)
  let profile: CutMachineProfile
  if (!partial) {
    profile = migrateCutMachineProfile(base)
  } else {
    const editable = { ...defaultEditableSettings(kind), ...partial }
    profile = migrateCutMachineProfile(profileFromEditable(kind, editable))
  }
  if (workshopCsikok) {
    return {
      ...profile,
      csikok: {
        ...workshopCsikok,
        hasitas:
          workshopCsikok.hasitas ?? CUT_PROFILE_FIXED.hasitas
      }
    }
  }
  return profile
}

export function cutMachineProfileLabel(p: CutMachineProfile): string {
  return p.kind === 'gabbiani' ? 'Gabbiani' : 'Sigma'
}

/** Terv fűrész ≠ aktuális gépprofil → gépfájl tilos. */
export const FURESZ_VALTOZOTT_UZENET =
  'A fűrészlap beállítása megváltozott, optimalizáld újra'

export function planKerfMatchesProfile(
  planFuresz: number | undefined,
  profileKerfMm: number,
  eps = 0.05
): boolean {
  if (planFuresz == null || !Number.isFinite(planFuresz)) return false
  return Math.abs(planFuresz - profileKerfMm) <= eps
}
