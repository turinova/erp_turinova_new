import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  buildGyartasbaPerfSummary,
  gyartasbaPerfFinish,
  gyartasbaPerfMark,
  gyartasbaPerfResetForTest,
  gyartasbaPerfStart
} from '@/lib/quotes/gyartasba-adas-perf'

afterEach(() => {
  gyartasbaPerfResetForTest()
  vi.restoreAllMocks()
})

describe('buildGyartasbaPerfSummary', () => {
  it('mappáig / tiszta mappa / teljes', () => {
    const s = buildGyartasbaPerfSummary('gyartasba', {
      t0_confirm: 1000,
      t1_save: 1000,
      t2_db: 3500,
      t3_list: 4200,
      t4_export: 4500,
      t5_folder: 9000,
      t6_print: 9200,
      t7_toast: 9300,
      t8_done: 9400
    })
    expect(s.untilFolderMs).toBe(3500)
    expect(s.folderOnlyMs).toBe(4500)
    expect(s.totalMs).toBe(8300)
    expect(s.spans.db).toBe(2500)
    expect(s.spans.folder).toBe(4500)
    expect(s.fromT0.t5_folder).toBe(8000)
  })

  it('hiányzó mappa mark → folderOnly null', () => {
    const s = buildGyartasbaPerfSummary('gyartasba', {
      t0_confirm: 0,
      t1_save: 10,
      t2_db: 100,
      t7_toast: 200
    })
    expect(s.folderOnlyMs).toBeNull()
    expect(s.untilFolderMs).toBeNull()
    expect(s.totalMs).toBe(200)
  })
})

describe('session marks', () => {
  it('első mark nyer; finish összefoglal', () => {
    let t = 0
    vi.spyOn(performance, 'now').mockImplementation(() => {
      t += 100
      return t
    })
    gyartasbaPerfStart('gyartasba')
    gyartasbaPerfMark('t1_save')
    gyartasbaPerfMark('t1_save')
    gyartasbaPerfMark('t2_db')
    gyartasbaPerfMark('t4_export')
    gyartasbaPerfMark('t5_folder')
    gyartasbaPerfMark('t7_toast')
    const s = gyartasbaPerfFinish()
    expect(s).not.toBeNull()
    expect(s!.spans.save).toBe(100)
    expect(s!.untilFolderMs).toBe(300)
    expect(s!.folderOnlyMs).toBe(100)
    expect(gyartasbaPerfFinish()).toBeNull()
  })
})
