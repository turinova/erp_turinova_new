import type { SupabaseClient } from '@supabase/supabase-js'

import { parseDimsFromDescription } from '@/lib/ar-figyelo/dims-parse'
import { invoiceLookupCodes, lineGroupKey } from '@/lib/ar-figyelo/engine'
import { loadMatchCandidates } from '@/lib/ar-figyelo/match-candidates'
import { loadMaterialCatalog } from '@/lib/ar-figyelo/match-catalog'
import {
  hasAnthropicMatchKey,
  rankMatchesWithAnthropic
} from '@/lib/ar-figyelo/match-anthropic'
import { rankMaterials } from '@/lib/ar-figyelo/match-score'
import {
  AI_MATCH_RULES_HIGH,
  AI_MATCH_RULES_LOW,
  AI_MATCH_RULES_MARGIN,
  type AiMatchCandidate,
  type AiMatchSource,
  type ParsedDims
} from '@/lib/ar-figyelo/types'

export type AiMatchRunStats = {
  groupsSeen: number
  suggested: number
  skippedLow: number
  failed: number
  llmCalls: number
  llmSkippedNoKey: number
}

const DEFAULT_LIMIT = 200
const LLM_DELAY_MS = 180

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

type PropRow = {
  id: string
  supplier_id: string | null
  group_key: string | null
  line_description: string | null
  invoice_line_id: string | null
}

function groupBucketKey(r: PropRow): string {
  const gk =
    r.group_key ||
    lineGroupKey({ description: r.line_description })
  return `${r.supplier_id ?? ''}::${gk}`
}

function needsLlm(ranked: AiMatchCandidate[]): boolean {
  if (ranked.length === 0) return false
  const top = ranked[0]!
  if (top.confidence < AI_MATCH_RULES_LOW) return false
  if (top.confidence >= AI_MATCH_RULES_HIGH) {
    const second = ranked[1]
    if (!second) return false
    return top.confidence - second.confidence < AI_MATCH_RULES_MARGIN
  }
  return true
}

function mergeLlm(
  rules: AiMatchCandidate[],
  llmPicks: Array<{
    materialId: string
    kind: 'sheet' | 'linear' | 'accessory'
    confidence: number
    reasonHu: string
  }>
): { top: AiMatchCandidate; source: AiMatchSource; candidates: AiMatchCandidate[] } | null {
  if (llmPicks.length === 0) {
    const top = rules[0]
    if (!top || top.confidence < AI_MATCH_RULES_LOW) return null
    return { top, source: 'rules', candidates: rules.slice(0, 5) }
  }

  const byKey = new Map(rules.map((c) => [`${c.kind}:${c.id}`, c]))
  const merged: AiMatchCandidate[] = []
  for (const p of llmPicks) {
    const base = byKey.get(`${p.kind}:${p.materialId}`)
    if (!base) continue
    const confidence =
      Math.round((p.confidence * 0.7 + base.confidence * 0.3) * 1000) / 1000
    merged.push({
      ...base,
      confidence,
      reason: p.reasonHu || base.reason
    })
  }
  // keep other strong rules candidates not in LLM picks
  for (const c of rules) {
    if (merged.some((m) => m.id === c.id && m.kind === c.kind)) continue
    if (c.confidence >= AI_MATCH_RULES_LOW) merged.push(c)
  }
  merged.sort((a, b) => b.confidence - a.confidence)
  const top = merged[0]
  if (!top || top.confidence < AI_MATCH_RULES_LOW) return null
  return { top, source: 'llm', candidates: merged.slice(0, 5) }
}

async function productCodesForLine(
  supabase: SupabaseClient,
  invoiceLineId: string | null
): Promise<string[]> {
  if (!invoiceLineId) return []
  const { data } = await supabase
    .from('nav_inbound_invoice_lines')
    .select('product_codes')
    .eq('id', invoiceLineId)
    .maybeSingle()
  if (!data || !Array.isArray(data.product_codes)) return []
  return (data.product_codes as unknown[]).map((c) => String(c))
}

async function persistSuggestion(
  supabase: SupabaseClient,
  tenantId: string,
  proposalIds: string[],
  payload: {
    status: 'suggested' | 'failed'
    source: AiMatchSource | null
    kind: 'sheet' | 'linear' | 'accessory' | null
    materialId: string | null
    confidence: number | null
    reason: string | null
    candidates: AiMatchCandidate[] | null
    dims: ParsedDims | null
  }
) {
  const now = new Date().toISOString()
  const { error } = await supabase
    .from('material_price_proposals')
    .update({
      ai_match_status: payload.status,
      ai_source: payload.source,
      ai_suggested_kind: payload.kind,
      ai_suggested_material_id: payload.materialId,
      ai_confidence: payload.confidence,
      ai_reason: payload.reason,
      ai_candidates: payload.candidates,
      ai_parsed_dims: payload.dims
        ? {
            thicknessMm: payload.dims.thicknessMm,
            lengthMm: payload.dims.lengthMm,
            widthMm: payload.dims.widthMm,
            kindHint: payload.dims.kindHint
          }
        : null,
      ai_suggested_at: now,
      updated_at: now
    })
    .eq('tenant_id', tenantId)
    .in('id', proposalIds)
    .eq('status', 'needs_match')

  if (error) {
    if (/ai_match_status|schema cache/i.test(error.message)) {
      throw new Error(
        'Futtasd a 20261041_ar_figyelo_ai_match migrációt az AI párosításhoz.'
      )
    }
    throw new Error(error.message)
  }
}

/** needs_match csoportokra rules (+ opcionális LLM) tippek. */
export async function runArFigyeloAiMatch(
  supabase: SupabaseClient,
  tenantId: string,
  opts?: { limit?: number; rulesOnly?: boolean }
): Promise<AiMatchRunStats> {
  const limit = Math.min(
    500,
    Math.max(1, opts?.limit ?? DEFAULT_LIMIT)
  )
  const rulesOnly = Boolean(opts?.rulesOnly)
  const stats: AiMatchRunStats = {
    groupsSeen: 0,
    suggested: 0,
    skippedLow: 0,
    failed: 0,
    llmCalls: 0,
    llmSkippedNoKey: 0
  }

  // Újrafuttatás: suggested tippeket is felülírjuk (javított rules/dekor).
  const { data, error } = await supabase
    .from('material_price_proposals')
    .select(
      'id, supplier_id, group_key, line_description, invoice_line_id, ai_match_status'
    )
    .eq('tenant_id', tenantId)
    .eq('status', 'needs_match')
    .or(
      'ai_match_status.is.null,ai_match_status.eq.suggested,ai_match_status.eq.failed,ai_match_status.eq.rejected'
    )
    .order('invoice_issue_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(4000)

  if (error) {
    if (/ai_match_status|schema cache/i.test(error.message)) {
      throw new Error(
        'Futtasd a 20261041_ar_figyelo_ai_match migrációt az AI párosításhoz.'
      )
    }
    throw new Error(error.message)
  }

  const buckets = new Map<string, PropRow[]>()
  for (const r of (data ?? []) as PropRow[]) {
    const key = groupBucketKey(r)
    const list = buckets.get(key) ?? []
    list.push(r)
    buckets.set(key, list)
  }

  const groups = [...buckets.values()].slice(0, limit)
  const canLlm = !rulesOnly && hasAnthropicMatchKey()
  const catalog = await loadMaterialCatalog(supabase, tenantId)

  for (const rows of groups) {
    stats.groupsSeen += 1
    const rep = rows[0]!
    const proposalIds = rows.map((r) => r.id)
    const description = rep.line_description
    const dims = parseDimsFromDescription(description)
    const rawCodes = await productCodesForLine(
      supabase,
      rep.invoice_line_id
    )
    // Forest: VTSZ első lehet; saját cikk hátrébb / csak leírásban
    const productCodes = invoiceLookupCodes({
      productCodes: rawCodes,
      description
    })

    try {
      const materials = await loadMatchCandidates(supabase, tenantId, dims, {
        description,
        productCodes,
        catalog
      })
      const ranked = rankMaterials(
        { description, productCodes, dims },
        materials
      )

      if (ranked.length === 0 || ranked[0]!.confidence < AI_MATCH_RULES_LOW) {
        stats.skippedLow += 1
        continue
      }

      let result: {
        top: AiMatchCandidate
        source: AiMatchSource
        candidates: AiMatchCandidate[]
      } | null = null

      // Accessories V1: csak rules / SKU — nincs LLM
      const topIsAccessory = ranked[0]?.kind === 'accessory'
      if (!needsLlm(ranked) || topIsAccessory) {
        result = {
          top: ranked[0]!,
          source: 'rules',
          candidates: ranked.slice(0, 5)
        }
      } else if (!canLlm) {
        stats.llmSkippedNoKey += 1
        result = {
          top: ranked[0]!,
          source: 'rules',
          candidates: ranked.slice(0, 5)
        }
      } else {
        if (stats.llmCalls > 0) await sleep(LLM_DELAY_MS)
        const sheetLinear = ranked.filter((c) => c.kind !== 'accessory')
        const { picks } = await rankMatchesWithAnthropic({
          description,
          productCodes: productCodes.length ? productCodes : rawCodes,
          dims,
          candidates: sheetLinear.length ? sheetLinear : ranked
        })
        stats.llmCalls += 1
        result = mergeLlm(ranked, picks)
      }

      if (!result) {
        stats.skippedLow += 1
        continue
      }

      await persistSuggestion(supabase, tenantId, proposalIds, {
        status: 'suggested',
        source: result.source,
        kind: result.top.kind,
        materialId: result.top.id,
        confidence: result.top.confidence,
        reason: result.top.reason,
        candidates: result.candidates,
        dims
      })
      stats.suggested += 1
    } catch (err) {
      stats.failed += 1
      const reason =
        err instanceof Error ? err.message.slice(0, 200) : 'AI hiba'
      try {
        await persistSuggestion(supabase, tenantId, proposalIds, {
          status: 'failed',
          source: null,
          kind: null,
          materialId: null,
          confidence: null,
          reason,
          candidates: null,
          dims
        })
      } catch {
        // migration / persist failure bubbled from outer if first group
        if (/20261041/.test(reason)) throw err
      }
    }
  }

  return stats
}
