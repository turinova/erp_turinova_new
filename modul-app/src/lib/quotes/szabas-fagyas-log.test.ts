import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  FAGYAS_LOG_KEY,
  FAGYAS_LOG_MAX,
  fagyasEsemenyAllit,
  fagyasLogOlvas,
  fagyasResetForTest,
  fagyasRogzit
} from '@/lib/quotes/szabas-fagyas-log'

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear() {
      map.clear()
    },
    getItem(key) {
      return map.get(key) ?? null
    },
    key(index) {
      return [...map.keys()][index] ?? null
    },
    removeItem(key) {
      map.delete(key)
    },
    setItem(key, value) {
      map.set(key, String(value))
    }
  }
}

describe('szabas fagyas log', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage())
  })

  afterEach(() => {
    fagyasResetForTest()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('200 ms alatt nem naplóz', () => {
    expect(fagyasRogzit(200, 'longtask')).toBeNull()
    expect(fagyasLogOlvas()).toEqual([])
  })

  it('200 ms fölött az aktuális eseményt írja', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    fagyasEsemenyAllit('gepvaltas')
    const row = fagyasRogzit(240.4, 'longtask')
    expect(row?.ms).toBe(240)
    expect(row?.esemeny).toBe('gepvaltas')
    expect(warn).toHaveBeenCalled()
    expect(fagyasLogOlvas()).toHaveLength(1)
  })

  it('a gyűrű az utolsó 50 bejegyzést tartja', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (let i = 0; i < FAGYAS_LOG_MAX + 3; i++) {
      fagyasRogzit(201 + i, 'longtask')
    }
    const rows = fagyasLogOlvas()
    expect(rows).toHaveLength(FAGYAS_LOG_MAX)
    expect(rows[0]?.ms).toBe(204)
    expect(localStorage.getItem(FAGYAS_LOG_KEY)).toBeTruthy()
  })
})
