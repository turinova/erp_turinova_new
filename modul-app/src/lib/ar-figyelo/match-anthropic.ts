/**
 * Ár figyelő AI párosítás — Anthropic tool_choice ranking.
 * Minta: lib/opti/parse-panel-image.ts
 */

import Anthropic from '@anthropic-ai/sdk'

import type { AiMatchCandidate, ParsedDims } from '@/lib/ar-figyelo/types'

const MATCH_MODEL =
  process.env.ANTHROPIC_MATCH_MODEL?.trim() || 'claude-sonnet-4-6'

const MAX_LLM_CANDIDATES = 12

export type LlmMatchPick = {
  materialId: string
  kind: 'sheet' | 'linear' | 'accessory'
  confidence: number
  reasonHu: string
}

function getClient(): Anthropic {
  const key = process.env.ANTHROPIC_API_KEY?.trim()
  if (!key) {
    throw new Error(
      'ANTHROPIC_API_KEY nincs beállítva. Add hozzá a .env.local fájlhoz.'
    )
  }
  return new Anthropic({ apiKey: key })
}

export function hasAnthropicMatchKey(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim())
}

const RANK_TOOL: Anthropic.Messages.Tool = {
  name: 'rank_material_matches',
  description:
    'Rank the best sheet/linear material matches for an invoice line. Only use IDs from the provided candidate list. Never invent IDs. Accessory is forbidden.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      picks: {
        type: 'array',
        maxItems: 3,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            materialId: { type: 'string' },
            kind: { type: 'string', enum: ['sheet', 'linear'] },
            confidence: {
              type: 'number',
              description: '0 to 1 self-assessed confidence'
            },
            reasonHu: {
              type: 'string',
              description: 'Rövid magyar indoklás (max ~80 karakter)'
            }
          },
          required: ['materialId', 'kind', 'confidence', 'reasonHu']
        }
      }
    },
    required: ['picks']
  }
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(1, n))
}

export async function rankMatchesWithAnthropic(input: {
  description: string | null
  productCodes: string[]
  dims: ParsedDims
  candidates: AiMatchCandidate[]
}): Promise<{ picks: LlmMatchPick[]; model: string }> {
  const allowed = new Map(
    input.candidates
      .slice(0, MAX_LLM_CANDIDATES)
      .map((c) => [`${c.kind}:${c.id}`, c] as const)
  )
  if (allowed.size === 0) {
    return { picks: [], model: MATCH_MODEL }
  }

  const client = getClient()
  const catalog = [...allowed.values()].map((c) => ({
    id: c.id,
    kind: c.kind,
    name: c.name,
    machineCode: c.machineCode ?? null,
    lengthMm: c.lengthMm,
    widthMm: c.widthMm,
    thicknessMm: c.thicknessMm,
    manufacturerName: c.manufacturerName ?? null,
    rulesConfidence: c.confidence,
    rulesReason: c.reason
  }))

  const userText = [
    'Párosítsd a számla tételt a törzsanyagokhoz (csak sheet/linear).',
    `Leírás: ${input.description ?? '—'}`,
    `Cikkszámok: ${input.productCodes.join(', ') || '—'}`,
    `Parsed dims: ${JSON.stringify({
      thicknessMm: input.dims.thicknessMm,
      lengthMm: input.dims.lengthMm,
      widthMm: input.dims.widthMm,
      kindHint: input.dims.kindHint
    })}`,
    `Kandidánsok (JSON): ${JSON.stringify(catalog)}`,
    'Válaszd a legjobb max 3 tippet. Csak a listából. Indoklás magyarul.'
  ].join('\n')

  const msg = await client.messages.create({
    model: MATCH_MODEL,
    max_tokens: 1024,
    tools: [RANK_TOOL],
    tool_choice: { type: 'tool', name: 'rank_material_matches' },
    messages: [{ role: 'user', content: userText }]
  })

  const block = msg.content.find(
    (b): b is Anthropic.Messages.ToolUseBlock =>
      b.type === 'tool_use' && b.name === 'rank_material_matches'
  )
  if (!block || typeof block.input !== 'object' || block.input == null) {
    throw new Error('Az AI nem adott érvényes párosítási választ.')
  }

  const raw = block.input as { picks?: unknown }
  const picksRaw = Array.isArray(raw.picks) ? raw.picks : []
  const picks: LlmMatchPick[] = []
  for (const p of picksRaw.slice(0, 3)) {
    if (!p || typeof p !== 'object') continue
    const row = p as Record<string, unknown>
    const materialId = String(row.materialId ?? '')
    const kind: LlmMatchPick['kind'] =
      row.kind === 'linear' ? 'linear' : row.kind === 'accessory' ? 'accessory' : 'sheet'
    const key = `${kind}:${materialId}` as const
    if (!allowed.has(key)) continue
    picks.push({
      materialId,
      kind,
      confidence: clamp01(Number(row.confidence)),
      reasonHu: String(row.reasonHu ?? 'AI tipp').slice(0, 120)
    })
  }

  return { picks, model: MATCH_MODEL }
}
