/**
 * Run: npx tsx --test src/lib/soft-stock/calc.test.ts
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  aggregateSoftOutByMaterial,
  boardAreaM2,
  softOutSheetsFromMaterialLine
} from '@/lib/soft-stock/calc'

describe('softOutSheetsFromMaterialLine', () => {
  const board = { boardGrainMm: 2800, boardCrossMm: 2070 }

  it('nem készletes / full board → egész tábla', () => {
    const q = softOutSheetsFromMaterialLine({
      sheetMaterialId: 'a',
      ...board,
      boardsCharged: 3,
      chargedSqm: 0
    })
    assert.equal(q, 3)
  })

  it('panel_area → charged_sqm / board_area (tört)', () => {
    const area = boardAreaM2(2800, 2070)!
    const charged = 1.2
    const q = softOutSheetsFromMaterialLine({
      sheetMaterialId: 'a',
      ...board,
      boardsCharged: 0,
      chargedSqm: charged
    })
    assert.equal(q, Math.round((charged / area) * 10000) / 10000)
  })

  it('kevert: full + charged', () => {
    const area = boardAreaM2(2800, 2070)!
    const q = softOutSheetsFromMaterialLine({
      sheetMaterialId: 'a',
      ...board,
      boardsCharged: 2,
      chargedSqm: 0.9
    })
    assert.equal(q, Math.round((2 + 0.9 / area) * 10000) / 10000)
  })

  it('érvénytelen méret → 0', () => {
    assert.equal(
      softOutSheetsFromMaterialLine({
        sheetMaterialId: 'a',
        boardGrainMm: 0,
        boardCrossMm: 2070,
        boardsCharged: 2,
        chargedSqm: 1
      }),
      0
    )
  })

  it('összevonás anyagonként', () => {
    const map = aggregateSoftOutByMaterial([
      {
        sheetMaterialId: 'a',
        ...board,
        boardsCharged: 1,
        chargedSqm: 0
      },
      {
        sheetMaterialId: 'a',
        ...board,
        boardsCharged: 2,
        chargedSqm: 0
      },
      {
        sheetMaterialId: 'b',
        ...board,
        boardsCharged: 1,
        chargedSqm: 0
      }
    ])
    assert.equal(map.get('a'), 3)
    assert.equal(map.get('b'), 1)
  })
})
