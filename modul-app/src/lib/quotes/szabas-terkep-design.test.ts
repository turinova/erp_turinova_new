import { describe, expect, it } from 'vitest'
import {
  approxFreeRects,
  classifyFreeRect,
  elsoSzelezesBands,
  eltehetoE
} from './szabas-terkep-design'

/** Plate-7 style: one small piece near top-left on 2800×2070. */
const plate7 = {
  bw: 2800,
  bh: 2070,
  placements: [{ x_mm: 20, y_mm: 20, w_mm: 782, h_mm: 150 }]
}

describe('szélezés visual (Opti board)', () => {
  it('plate-7: no full-board bottom trim under eltehető', () => {
    const bands = elsoSzelezesBands(
      plate7.bw,
      plate7.bh,
      plate7.placements,
      20
    )
    expect(bands.some((b) => b.y + b.h > plate7.bh - 1 && b.w > 1000)).toBe(
      false
    )
    /** Left RX only along the used strip. */
    const left = bands.find((b) => b.x === 0 && b.w <= 25)
    expect(left).toMatchObject({
      x: 0,
      y: 20,
      w: 20,
      h: 150
    })
  })

  it('plate-7: large free below is eltehető to raw edges', () => {
    const free = approxFreeRects(plate7.bw, plate7.bh, plate7.placements)
    const below = free.find((r) => r.y >= 170)
    expect(below).toBeTruthy()
    expect(below!.x).toBe(0)
    expect(below!.w).toBe(2800)
    expect(eltehetoE(below!.w, below!.h)).toBe(true)
    expect(
      classifyFreeRect(
        below!,
        plate7.bw,
        plate7.bh,
        plate7.placements
      )
    ).toBe('remnant')
  })

  it('plate-7: right of piece in strip is waste, not hátulsó', () => {
    const free = approxFreeRects(plate7.bw, plate7.bh, plate7.placements)
    const right = free.find((r) => r.x >= 800 && r.y < 200)
    expect(right).toBeTruthy()
    expect(
      classifyFreeRect(right!, plate7.bw, plate7.bh, plate7.placements)
    ).toBe('waste')
  })

  it('bottom RY only when strip sits on bottom edge', () => {
    const placements = [
      { x_mm: 20, y_mm: 2050, w_mm: 800, h_mm: 10 }
    ]
    const bands = elsoSzelezesBands(2800, 2070, placements, 20)
    expect(bands.some((b) => b.y >= 2050 && b.h <= 25)).toBe(true)
  })

  it('empty board: no szélezés bands, full remnant', () => {
    expect(elsoSzelezesBands(2800, 2070, [], 20)).toEqual([])
    const free = approxFreeRects(2800, 2070, [])
    expect(classifyFreeRect(free[0]!, 2800, 2070, [])).toBe('remnant')
  })
})
