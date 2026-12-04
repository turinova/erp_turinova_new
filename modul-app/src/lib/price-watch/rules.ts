import { normalizeText } from '@/lib/price-watch/normalize'
import type { SupplierRules } from '@/lib/price-watch/types'

export const RULES_PRESET_KEYS = ['forest', 'fafer', 'erfa', 'generic'] as const
export type RulesPresetKey = (typeof RULES_PRESET_KEYS)[number]

/**
 * Forest v1: csak táblás (BÚTORLAP / PerfectSense / PVC magasfényű).
 * Munkalap, [T] töredék, fali panel, laminát fóliák → skip.
 * Kulcs: OWN cikkszám.
 */
export const FOREST_RULES: SupplierRules = {
  keySource: 'product_code',
  units: {
    PIECE: 'sheet',
    DB: 'sheet',
    LINEAR_METER: 'fm',
    FM: 'fm',
    M: 'fm',
    SQUARE_METER: 'm2',
    M2: 'm2',
    PACK: 'ignore'
  },
  skipPrefixes: ['[t]'],
  skipContains: [
    'vasalas',
    'vizzaro',
    'abs elzaro',
    'elzarok',
    'tekercsbontasi',
    'raklap',
    'fuvardij',
    'fogantyu',
    'ontapados',
    'golyos',
    'toloajto',
    'butorpánt',
    'butorpant',
    'evokesztarto',
    'asztalab',
    'gola',
    'fds ',
    'munkalap',
    'asztallap',
    'fali panel',
    'falipanel',
    'laminat tabla',
    'kezdo profil',
    'zaro profil'
  ],
  kindFrom: 'words',
  outlierPct: 30,
  sheetOnly: true
}

/**
 * Fa-Feri v1: csak táblás. Munkalap / asztallap → skip (később).
 * Kulcs: dekor + méret (a OWN mező VTSZ / zaj).
 */
export const FAFER_RULES: SupplierRules = {
  keySource: 'decor_dims',
  units: {
    PIECE: 'sheet',
    DB: 'sheet'
  },
  skipContains: [
    'rendeltetesi',
    'lerakasi',
    'vizzaro',
    'abs ',
    'hatfal',
    'falburkolo',
    'fuvardij',
    'raklap',
    'munkalap',
    'asztallap',
    'retegelt',
    'hdf'
  ],
  kindFrom: 'dims',
  outlierPct: 30,
  /** v1: csak sheet. */
  sheetOnly: true
}

export const ERFA_RULES: SupplierRules = {
  keySource: 'product_code',
  codeStripTrailing: '.',
  units: {
    TBL: 'sheet',
    TABLE: 'sheet',
    PIECE: 'cut_piece',
    DB: 'cut_piece',
    LINEAR_METER: 'fm',
    FM: 'fm',
    M: 'fm',
    SZL: 'ignore',
    SZE: 'ignore'
  },
  skipContains: [
    'teritojarat',
    'teritojarat',
    'fuvardij',
    'elzaras',
    'elzaras',
    'szabas',
    'ellec',
    'abs ',
    'katalogus',
    'megrendeles szabasa',
    'munkalap',
    'asztallap'
  ],
  kindFrom: 'words',
  outlierPct: 30,
  /** v1: csak táblás (TBL); munkalap / FM később. */
  sheetOnly: true
}

/** Új / ismeretlen beszállító — csak kézi párosítás után lesz árjavaslat. */
export const GENERIC_RULES: SupplierRules = {
  keySource: 'product_code',
  units: {
    PIECE: 'sheet_or_strand',
    DB: 'sheet_or_strand',
    TBL: 'sheet',
    LINEAR_METER: 'fm',
    FM: 'fm',
    M: 'fm',
    SQUARE_METER: 'm2',
    M2: 'm2'
  },
  skipContains: [
    'fuvar',
    'raklap',
    'dij',
    'szolgaltatas',
    'engedmeny',
    'kedvezmeny'
  ],
  kindFrom: 'words',
  outlierPct: 30
}

const PRESETS: Record<RulesPresetKey, SupplierRules> = {
  forest: FOREST_RULES,
  fafer: FAFER_RULES,
  erfa: ERFA_RULES,
  generic: GENERIC_RULES
}

export function getPresetRules(key: RulesPresetKey): SupplierRules {
  return structuredClone(PRESETS[key])
}

export function detectPresetKey(supplierName: string | null | undefined): RulesPresetKey {
  const n = normalizeText(supplierName)
  if (n.includes('forest')) return 'forest'
  if (n.includes('fa feri') || n.includes('faferi')) return 'fafer'
  if (n.includes('er fa') || n.includes('erfa')) return 'erfa'
  return 'generic'
}

export function resolveRulesForSupplier(input: {
  name: string | null | undefined
  stored?: unknown
}): { rules: SupplierRules; preset: RulesPresetKey; fromStore: boolean } {
  const parsed = parseStoredRules(input.stored)
  if (parsed) {
    return { rules: parsed, preset: detectPresetKey(input.name), fromStore: true }
  }
  const preset = detectPresetKey(input.name)
  return { rules: getPresetRules(preset), preset, fromStore: false }
}

export function parseStoredRules(raw: unknown): SupplierRules | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (o.keySource !== 'product_code' && o.keySource !== 'decor_dims' && o.keySource !== 'description') {
    return null
  }
  if (!o.units || typeof o.units !== 'object') return null
  const units: Record<string, import('./types').UnitMeaning> = {}
  for (const [k, v] of Object.entries(o.units as Record<string, unknown>)) {
    if (
      v === 'sheet' ||
      v === 'strand' ||
      v === 'sheet_or_strand' ||
      v === 'fm' ||
      v === 'm2' ||
      v === 'cut_piece' ||
      v === 'ignore'
    ) {
      units[k.toUpperCase()] = v
    }
  }
  const kindFrom = o.kindFrom === 'dims' || o.kindFrom === 'code_prefix' ? o.kindFrom : 'words'
  const outlier = Number(o.outlierPct)
  return {
    keySource: o.keySource,
    codeStripTrailing: typeof o.codeStripTrailing === 'string' ? o.codeStripTrailing : undefined,
    units,
    skipPrefixes: Array.isArray(o.skipPrefixes)
      ? o.skipPrefixes.map(String)
      : undefined,
    skipContains: Array.isArray(o.skipContains)
      ? o.skipContains.map(String)
      : undefined,
    kindFrom,
    outlierPct: Number.isFinite(outlier) && outlier > 0 ? outlier : 30,
    sheetOnly: Boolean(o.sheetOnly)
  }
}
