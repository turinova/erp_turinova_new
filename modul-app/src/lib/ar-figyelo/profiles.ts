import { normalizeDescKey } from '@/lib/ar-figyelo/engine'
import type { MaterialKind } from '@/lib/ar-figyelo/types'

/**
 * Beszállítói számla-értelmezési profil. Új beszállító = új bejegyzés itt
 * (vagy `generic`), a feldolgozási lánc változatlan.
 */
export const AR_PROFILE_KEYS = [
  'generic',
  'forest',
  'erfa',
  'fafer',
  'hranipex'
] as const
export type ArProfileKey = (typeof AR_PROFILE_KEYS)[number]

export type ArSupplierProfile = {
  key: ArProfileKey
  label: string
  /** Beszerzőnek: mire számíthat ennél a beszállítónál. */
  note: string
  /** Név alapú automatikus felismerés (ékezet nélküli, kisbetűs név). */
  detect: RegExp | null
  /** Cikkszám → Termék automatikus párosítás engedélyezett. */
  skuAutoMap: boolean
  /** Beszállító-specifikus zaj (ékezet nélküli leírásra). */
  extraNoise: RegExp | null
}

/** Minden profilban: ezek nem termékek, hanem szálas anyagok. */
const LINEAR_DESC_RE =
  /\b(munkalap|munkalapok|worktop|konyhapult|pultlap|falipanel|fali panel|hatfal panel)\b/

const PROFILES: Record<ArProfileKey, ArSupplierProfile> = {
  generic: {
    key: 'generic',
    label: 'Általános',
    note: 'Cikkszám alapján párosít, ha van; különben a tétel neve alapján.',
    detect: null,
    skuAutoMap: true,
    extraNoise: null
  },
  forest: {
    key: 'forest',
    label: 'Forest',
    note: 'Saját cikkszám minden tételen — a termékeket magától párosítja. A munkalap szálas anyag.',
    detect: /\bforest\b/,
    skuAutoMap: true,
    extraNoise: null
  },
  erfa: {
    key: 'erfa',
    label: 'ER-FA',
    note: 'Nincs cikkszám; a tétel nevéből (dekor, méret, vastagság) párosít.',
    detect: /\ber-?fa\b/,
    skuAutoMap: false,
    extraNoise: null
  },
  fafer: {
    key: 'fafer',
    label: 'Fa-Feri',
    note: 'Csak VTSZ van a számlán (az nem cikkszám); a tétel nevéből párosít.',
    detect: /\bfa-?feri\b/,
    skuAutoMap: false,
    extraNoise: null
  },
  hranipex: {
    key: 'hranipex',
    label: 'Hranipex',
    note: 'Nincs cikkszám, a név 26 karakter után levágva érkezik — első alkalommal kézi párosítás kell.',
    detect: /\bhranipex\b/,
    skuAutoMap: false,
    extraNoise: null
  }
}

export function listArProfiles(): ArSupplierProfile[] {
  return AR_PROFILE_KEYS.map((k) => PROFILES[k])
}

export function parseArProfileKey(raw: unknown): ArProfileKey | null {
  return typeof raw === 'string' &&
    (AR_PROFILE_KEYS as readonly string[]).includes(raw)
    ? (raw as ArProfileKey)
    : null
}

/** Beállított profil, különben név alapján felismert, különben általános. */
export function resolveArProfile(supplier: {
  name?: string | null
  ar_profile?: string | null
}): ArSupplierProfile {
  const explicit = parseArProfileKey(supplier.ar_profile)
  if (explicit) return PROFILES[explicit]
  return detectArProfile(supplier.name)
}

export function detectArProfile(name: string | null | undefined): ArSupplierProfile {
  const n = normalizeDescKey(name)
  for (const key of AR_PROFILE_KEYS) {
    const p = PROFILES[key]
    if (p.detect && p.detect.test(n)) return p
  }
  return PROFILES.generic
}

/**
 * Leírásból kényszerített anyagfajta (null = nincs vélemény).
 * Pl. Forest munkalap cikkszámmal is szálas, nem termék.
 */
export function profileKindFromDescription(
  _profile: ArSupplierProfile,
  description: string | null | undefined
): MaterialKind | null {
  const n = normalizeDescKey(description)
  if (LINEAR_DESC_RE.test(n)) return 'linear'
  return null
}

export function profileNoise(
  profile: ArSupplierProfile,
  description: string | null | undefined
): boolean {
  return profile.extraNoise != null && profile.extraNoise.test(normalizeDescKey(description))
}
