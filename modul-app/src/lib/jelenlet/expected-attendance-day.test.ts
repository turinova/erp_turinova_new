import { describe, expect, it } from 'vitest'

import { isExpectedAttendanceDay } from './hours'

describe('isExpectedAttendanceDay — szombat opcionális', () => {
  const today = '2026-12-18' // péntek

  it('szombat worksOnSaturday=true sem elvárt (üres nem teendő)', () => {
    expect(
      isExpectedAttendanceDay({
        ymd: '2026-12-12', // szombat
        worksOnSaturday: true,
        todayYmd: today,
        onlyPast: true
      })
    ).toBe(false)
  })

  it('szombat worksOnSaturday=false sem elvárt', () => {
    expect(
      isExpectedAttendanceDay({
        ymd: '2026-12-12',
        worksOnSaturday: false,
        todayYmd: today,
        onlyPast: true
      })
    ).toBe(false)
  })

  it('áthelyezett munkanap szombaton elvárt', () => {
    expect(
      isExpectedAttendanceDay({
        ymd: '2026-12-12',
        worksOnSaturday: false,
        isRelocatedWork: true,
        todayYmd: today,
        onlyPast: true
      })
    ).toBe(true)
  })

  it('hétköznap elvárt', () => {
    expect(
      isExpectedAttendanceDay({
        ymd: '2026-12-15', // hétfő
        worksOnSaturday: false,
        todayYmd: today,
        onlyPast: true
      })
    ).toBe(true)
  })

  it('vasárnap sosem elvárt', () => {
    expect(
      isExpectedAttendanceDay({
        ymd: '2026-12-13',
        worksOnSaturday: true,
        todayYmd: today,
        onlyPast: true
      })
    ).toBe(false)
  })
})
