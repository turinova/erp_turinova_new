import type { SupabaseClient } from '@supabase/supabase-js'

import {
  dekorBase,
  materialDekorKeys
} from '@/lib/ar-figyelo/dekor-key'
import type { ScoreableMaterial } from '@/lib/ar-figyelo/match-score'

function mfrName(
  manufacturers:
    | { name: string }
    | { name: string }[]
    | null
    | undefined
): string | null {
  if (!manufacturers) return null
  const row = Array.isArray(manufacturers) ? manufacturers[0] : manufacturers
  return row?.name ? String(row.name) : null
}

export type MaterialCatalog = {
  sheets: ScoreableMaterial[]
  linears: ScoreableMaterial[]
  accessories: ScoreableMaterial[]
  /** lower(sku) → accessory */
  bySku: Map<string, ScoreableMaterial>
  byExact: Map<string, ScoreableMaterial[]>
  byBase: Map<string, ScoreableMaterial[]>
}

function indexMaterial(
  cat: MaterialCatalog,
  m: ScoreableMaterial
) {
  const { exact, base } = materialDekorKeys(m)
  if (exact) {
    const list = cat.byExact.get(exact) ?? []
    list.push(m)
    cat.byExact.set(exact, list)
  }
  if (base) {
    const list = cat.byBase.get(base) ?? []
    list.push(m)
    cat.byBase.set(base, list)
  }
}

/** Tenant aktív sheet + linear + accessory — dekor / SKU index. */
export async function loadMaterialCatalog(
  supabase: SupabaseClient,
  tenantId: string
): Promise<MaterialCatalog> {
  const cat: MaterialCatalog = {
    sheets: [],
    linears: [],
    accessories: [],
    bySku: new Map(),
    byExact: new Map(),
    byBase: new Map()
  }

  // Accessories (60k+): NEM töltjük a katalógusba — SKU pontlekérdezés
  // a match-candidates / sync oldalon (resolveAccessorySku*).
  const [sheetsRes, linearsRes] = await Promise.all([
    supabase
      .from('sheet_materials')
      .select(
        `
        id,
        name,
        machine_code,
        length_mm,
        width_mm,
        thickness_mm,
        manufacturers ( name )
      `
      )
      .eq('tenant_id', tenantId)
      .eq('active', true)
      .is('deleted_at', null)
      .limit(5000),
    supabase
      .from('linear_materials')
      .select(
        `
        id,
        name,
        length_mm,
        width_mm,
        thickness_mm,
        manufacturers ( name )
      `
      )
      .eq('tenant_id', tenantId)
      .eq('active', true)
      .is('deleted_at', null)
      .limit(5000)
  ])

  if (sheetsRes.error) {
    console.error('match-catalog sheets', sheetsRes.error.message)
  }
  if (linearsRes.error) {
    console.error('match-catalog linears', linearsRes.error.message)
  }

  for (const row of sheetsRes.data ?? []) {
    const m: ScoreableMaterial = {
      id: row.id as string,
      kind: 'sheet',
      name: String(row.name),
      machineCode: (row.machine_code as string | null) ?? null,
      lengthMm: row.length_mm == null ? null : Number(row.length_mm),
      widthMm: row.width_mm == null ? null : Number(row.width_mm),
      thicknessMm:
        row.thickness_mm == null ? null : Number(row.thickness_mm),
      manufacturerName: mfrName(
        row.manufacturers as { name: string } | { name: string }[] | null
      )
    }
    cat.sheets.push(m)
    indexMaterial(cat, m)
  }

  for (const row of linearsRes.data ?? []) {
    const m: ScoreableMaterial = {
      id: row.id as string,
      kind: 'linear',
      name: String(row.name),
      machineCode: null,
      lengthMm: row.length_mm == null ? null : Number(row.length_mm),
      widthMm: row.width_mm == null ? null : Number(row.width_mm),
      thicknessMm:
        row.thickness_mm == null ? null : Number(row.thickness_mm),
      manufacturerName: mfrName(
        row.manufacturers as { name: string } | { name: string }[] | null
      )
    }
    cat.linears.push(m)
    indexMaterial(cat, m)
  }

  return cat
}

function thickOk(
  a: number | null | undefined,
  b: number | null | undefined
): boolean {
  if (a == null || b == null) return true
  return Math.abs(a - b) <= 1.05
}

function widthOk(
  a: number | null | undefined,
  b: number | null | undefined
): boolean {
  if (a == null || b == null) return true
  return Math.abs(a - b) <= 10
}

function uniq(rows: ScoreableMaterial[]): ScoreableMaterial[] {
  const seen = new Set<string>()
  const out: ScoreableMaterial[] = []
  for (const r of rows) {
    const k = `${r.kind}:${r.id}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push(r)
  }
  return out
}

/**
 * Dekor kulcsok + méret alapján kandidánsok a katalógusból
 * (pontos → alap → vastagság/méret fallback).
 */
export function candidatesFromCatalog(
  cat: MaterialCatalog,
  input: {
    dekorKeys: string[]
    thicknessMm: number | null
    lengthMm: number | null
    widthMm: number | null
    kindHint: 'sheet' | 'linear' | 'accessory' | null
    productCodes?: string[]
  }
): ScoreableMaterial[] {
  const codes = (input.productCodes ?? [])
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean)

  // Forest SKU exact → accessory előre
  const skuHits: ScoreableMaterial[] = []
  for (const c of codes) {
    const acc = cat.bySku.get(c)
    if (acc) skuHits.push(acc)
  }
  if (skuHits.length > 0 && input.kindHint === 'accessory') {
    return uniq(skuHits).slice(0, 20)
  }

  const wantSheet =
    input.kindHint !== 'linear' && input.kindHint !== 'accessory'
  const wantLinear =
    input.kindHint !== 'sheet' && input.kindHint !== 'accessory'
  const poolKind = (m: ScoreableMaterial) =>
    (m.kind === 'sheet' && wantSheet) || (m.kind === 'linear' && wantLinear)

  const hits: ScoreableMaterial[] = [...skuHits]

  for (const k of input.dekorKeys) {
    for (const m of cat.byExact.get(k) ?? []) {
      if (!poolKind(m)) continue
      if (!thickOk(m.thicknessMm, input.thicknessMm)) continue
      if (m.kind === 'linear' && !widthOk(m.widthMm, input.widthMm)) continue
      hits.push(m)
    }
  }

  if (hits.length === 0) {
    for (const k of input.dekorKeys) {
      const bases = new Set([dekorBase(k), k])
      for (const b of bases) {
        for (const m of cat.byBase.get(b) ?? []) {
          if (!poolKind(m)) continue
          if (!thickOk(m.thicknessMm, input.thicknessMm)) continue
          if (m.kind === 'linear' && !widthOk(m.widthMm, input.widthMm))
            continue
          hits.push(m)
        }
      }
    }
  }

  let out = uniq(hits)

  // Fallback: vastagság + L×W / linear W a teljes poolból (dekor nélkül)
  if (out.length === 0 && input.thicknessMm != null) {
    const pool = [
      ...(wantSheet ? cat.sheets : []),
      ...(wantLinear ? cat.linears : [])
    ]
    out = pool.filter((m) => {
      if (!thickOk(m.thicknessMm, input.thicknessMm)) return false
      if (m.kind === 'sheet' && input.lengthMm != null && input.widthMm != null) {
        if (m.lengthMm == null || m.widthMm == null) return false
        const dMax = Math.max(input.lengthMm, input.widthMm)
        const dMin = Math.min(input.lengthMm, input.widthMm)
        const mMax = Math.max(m.lengthMm, m.widthMm)
        const mMin = Math.min(m.lengthMm, m.widthMm)
        return Math.abs(dMax - mMax) <= 10 && Math.abs(dMin - mMin) <= 10
      }
      if (m.kind === 'linear' && input.widthMm != null && input.widthMm < 500) {
        return widthOk(m.widthMm, input.widthMm)
      }
      return false
    })
  }

  return out.slice(0, 80)
}
