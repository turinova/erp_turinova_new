import { NextResponse } from 'next/server'

import {
  listCuttingPlanKiadasokAction,
  listQuoteCuttingPlanMachineIdsAction,
  loadCuttingPlanAction,
  loadCuttingPlanKiadasSnapshotAction,
  markGepreKuldveAction,
  saveCuttingPlanAction,
  type SaveCuttingPlanInput
} from '@/lib/quotes/cutting-plan-actions'
import { gyartasbaAdasTurinovaAction } from '@/lib/quotes/gyartasba-adas-pipeline'
import type { SuggestionSnapshot } from '@/lib/quotes/production-actions'
import { suggestQuoteProduction } from '@/lib/quotes/suggest-production-action'

export const dynamic = 'force-dynamic'

type Body = {
  op?: string
  quoteId?: string
  machineId?: string
  kiadas?: number
  input?: SaveCuttingPlanInput
  productionDate?: string
  expectedVerzio?: number
  suggestionSnapshot?: SuggestionSnapshot | null
  files?: { name: string; role: 'program' | 'list' }[]
}

export async function POST(request: Request) {
  let body: Body
  try {
    body = (await request.json()) as Body
  } catch {
    return NextResponse.json(
      { ok: false, code: 'validation', message: 'Érvénytelen kérés.' },
      { status: 400 }
    )
  }

  const op = String(body.op || '')
  const quoteId = String(body.quoteId || body.input?.quoteId || '').trim()
  const machineId = String(body.machineId || body.input?.machineId || '').trim()

  switch (op) {
    case 'load':
      return NextResponse.json(await loadCuttingPlanAction(quoteId, machineId))
    case 'save':
      if (!body.input) {
        return NextResponse.json(
          { ok: false, code: 'validation', message: 'Hiányzó mentés.' },
          { status: 400 }
        )
      }
      return NextResponse.json(await saveCuttingPlanAction(body.input))
    case 'listKiadas':
      return NextResponse.json(
        await listCuttingPlanKiadasokAction(quoteId, machineId)
      )
    case 'loadKiadasSnapshot':
      return NextResponse.json(
        await loadCuttingPlanKiadasSnapshotAction(
          quoteId,
          machineId,
          Number(body.kiadas) || 0
        )
      )
    case 'planMachines':
      return NextResponse.json(
        await listQuoteCuttingPlanMachineIdsAction(quoteId)
      )
    case 'markSent':
      return NextResponse.json(
        await markGepreKuldveAction({
          quoteId,
          machineId,
          kiadas: Number(body.kiadas) || 0,
          files: body.files
        })
      )
    case 'gyartasba':
      return NextResponse.json(
        await gyartasbaAdasTurinovaAction({
          quoteId,
          machineId,
          productionDate: String(body.productionDate || ''),
          expectedVerzio: Number(body.expectedVerzio) || 0,
          suggestionSnapshot: body.suggestionSnapshot ?? null
        })
      )
    case 'suggest':
      return NextResponse.json(await suggestQuoteProduction(quoteId))
    default:
      return NextResponse.json(
        { ok: false, code: 'validation', message: 'Ismeretlen művelet.' },
        { status: 400 }
      )
  }
}
