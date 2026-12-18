import { describe, expect, it } from 'vitest'

import {
  FELIRAT_FEKVO_M,
  hasMegjegyzesCsillag,
  pieceTooltipText,
  planPieceLabel,
  renderPieceLabelSvg,
  szEgeszMm
} from './darab-felirat'

describe('darab-felirat', () => {
  it('csillag megjegyzésnél', () => {
    expect(hasMegjegyzesCsillag('szétv 2db 40')).toBe(true)
    expect(hasMegjegyzesCsillag('-')).toBe(false)
    expect(hasMegjegyzesCsillag('')).toBe(false)
  })

  it('80 mm magas: szám látszik, nem hidden', () => {
    const p = planPieceLabel({
      drawWMm: 651,
      drawHMm: 80,
      szam: 12,
      M: FELIRAT_FEKVO_M
    })
    expect(p.mode).not.toBe('hidden')
    expect(p.numberText).toBe('12')
    expect(p.edgeW).toBe('651')
    expect(p.edgeH).toBe('80')
  })

  it('130 mm szétv: csillag + szám', () => {
    const p = planPieceLabel({
      drawWMm: 842,
      drawHMm: 130,
      szam: 22,
      megjegyzes: 'szétv 2db 40',
      M: FELIRAT_FEKVO_M
    })
    expect(p.mode).not.toBe('hidden')
    expect(p.numberText).toBe('22*')
    expect(p.csillag).toBe(true)
  })

  it('fekvő 130×595: full élméretek a rajz irányában', () => {
    const p = planPieceLabel({
      drawWMm: 595,
      drawHMm: 130,
      szam: 5,
      M: FELIRAT_FEKVO_M
    })
    expect(p.mode).toBe('full')
    expect(p.edgeW).toBe('595')
    expect(p.edgeH).toBe('130')
    expect(p.fontEdgeMm).toBeGreaterThan(0)
    const svg = renderPieceLabelSvg(p, { x: 0, y: 0, M: FELIRAT_FEKVO_M })
    expect(svg).toMatch(/>595</)
    expect(svg).toMatch(/>130</)
    expect(svg).toMatch(/rotate\(-90/)
  })

  it('nagyobb darab: full, élméretek', () => {
    const p = planPieceLabel({
      drawWMm: 600,
      drawHMm: 400,
      szam: 3,
      M: FELIRAT_FEKVO_M
    })
    expect(p.mode).toBe('full')
    expect(p.edgeW).toBe('600')
    expect(p.edgeH).toBe('400')
    const svg = renderPieceLabelSvg(p, { x: 0, y: 0, M: FELIRAT_FEKVO_M })
    expect(svg).toMatch(/>3</)
    expect(svg).toMatch(/>600</)
    expect(svg).toMatch(/>400</)
  })

  it('maradék egész mm', () => {
    expect(szEgeszMm(123.9)).toBe('123')
    expect(szEgeszMm(100)).toBe('100')
  })

  it('tooltip sorok', () => {
    const t = pieceTooltipText({
      szam: 22,
      hossz: 842,
      szel: 130,
      megjegyzes: 'szétv 2db 40',
      el1: '1-2',
      el1Nev: 'ABS2'
    })
    expect(t).toMatch(/Tétel 22\*/)
    expect(t).toMatch(/842 × 130/)
    expect(t).toMatch(/Élzárás 1-2/)
    expect(t).toMatch(/szétv 2db 40/)
  })
})
