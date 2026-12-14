import assert from 'node:assert/strict'
import { test } from 'node:test'

import { readyOffsetWorkdays } from './production-eta'
import {
  addWorkdaysYmd,
  nextWorkdayAfter,
  pickProductionSlot,
  type SuggestMachine
} from './suggest-production'

const gyuri: SuggestMachine = {
  id: 'g',
  name: 'Gyuri',
  usage_limit_per_day: 160,
  machine_type: 'manual',
  priority: 10,
  max_job_fm: 20
}
const gabb: SuggestMachine = {
  id: 'b',
  name: 'Gabbiani',
  usage_limit_per_day: 380,
  machine_type: 'auto',
  priority: 1,
  max_job_fm: null
}
const sigma: SuggestMachine = {
  id: 's',
  name: 'Sigma',
  usage_limit_per_day: 550,
  machine_type: 'auto',
  priority: 2,
  max_job_fm: null
}

const machines = [gyuri, gabb, sigma]
const emptyCal = new Map<string, string>()

test('short job → manual', () => {
  const slot = pickProductionSlot({
    cuttingFm: 8,
    machines,
    loadByDay: new Map(),
    startDay: '2026-12-15',
    calendar: emptyCal
  })
  assert.equal(slot?.machine.id, 'g')
  assert.equal(slot?.day, '2026-12-15')
})

test('short spills to auto same day when manual full', () => {
  const load = new Map([['g', 160]])
  const loadByDay = new Map([['2026-12-15', load]])
  const slot = pickProductionSlot({
    cuttingFm: 10,
    machines,
    loadByDay,
    startDay: '2026-12-15',
    calendar: emptyCal
  })
  assert.equal(slot?.machine.id, 'b')
  assert.equal(slot?.day, '2026-12-15')
})

test('>=20 fm never on manual', () => {
  const slot = pickProductionSlot({
    cuttingFm: 25,
    machines,
    loadByDay: new Map(),
    startDay: '2026-12-15',
    calendar: emptyCal
  })
  assert.equal(slot?.machine.id, 'b')
})

test('prefers Gabbiani over Sigma', () => {
  const slot = pickProductionSlot({
    cuttingFm: 100,
    machines,
    loadByDay: new Map(),
    startDay: '2026-12-15',
    calendar: emptyCal
  })
  assert.equal(slot?.machine.id, 'b')
})

test('Sigma when Gabbiani full', () => {
  const load = new Map([['b', 380]])
  const loadByDay = new Map([['2026-12-15', load]])
  const slot = pickProductionSlot({
    cuttingFm: 100,
    machines,
    loadByDay,
    startDay: '2026-12-15',
    calendar: emptyCal
  })
  assert.equal(slot?.machine.id, 's')
})

test('oversized may exceed limit on under-50% day', () => {
  const slot = pickProductionSlot({
    cuttingFm: 600,
    machines,
    loadByDay: new Map(),
    startDay: '2026-12-15',
    calendar: emptyCal
  })
  assert.equal(slot?.machine.id, 'b')
  assert.equal(slot?.loadAfter, 600)
})

test('nextWorkdayAfter skips weekend', () => {
  assert.equal(nextWorkdayAfter('2026-12-11', emptyCal), '2026-12-14')
})

test('addWorkdaysYmd', () => {
  assert.equal(addWorkdaysYmd('2026-12-15', 2, emptyCal), '2026-12-17')
  assert.equal(addWorkdaysYmd('2026-12-11', 1, emptyCal), '2026-12-14')
})

test('readyOffsetWorkdays size ladder', () => {
  assert.equal(readyOffsetWorkdays(30, false), 1)
  assert.equal(readyOffsetWorkdays(100, false), 2)
  assert.equal(readyOffsetWorkdays(45, true), 2)
  assert.equal(readyOffsetWorkdays(80, true), 3)
  assert.equal(readyOffsetWorkdays(199.9, true), 3)
  assert.equal(readyOffsetWorkdays(200, true), 4)
})

test('Tue Dec 15 + 2 WD = Thu Dec 17 (not Sat)', () => {
  assert.equal(addWorkdaysYmd('2026-12-15', 2, emptyCal), '2026-12-17')
  const weekday = new Intl.DateTimeFormat('hu-HU', { weekday: 'long' }).format(
    new Date('2026-12-17T12:00:00')
  )
  assert.equal(weekday, 'csütörtök')
})

test('Fri + 2 WD skips weekend → Tue', () => {
  assert.equal(addWorkdaysYmd('2026-12-18', 2, emptyCal), '2026-12-22')
})

test('slipping auto is ranked after non-slipping auto, same day', () => {
  const slot = pickProductionSlot({
    cuttingFm: 100,
    machines,
    loadByDay: new Map(),
    startDay: '2026-12-15',
    calendar: emptyCal,
    slipByMachineId: { b: 2, s: 0 }
  })
  assert.equal(slot?.machine.id, 's')
  assert.equal(slot?.day, '2026-12-15')
})

test('slip never pushes the cut day', () => {
  const slot = pickProductionSlot({
    cuttingFm: 100,
    machines,
    loadByDay: new Map(),
    startDay: '2026-12-15',
    calendar: emptyCal,
    slipByMachineId: { b: 2, s: 2 }
  })
  assert.equal(slot?.machine.id, 'b')
  assert.equal(slot?.day, '2026-12-15')
})

test('manual without max_job_fm gets no job', () => {
  const openManual: SuggestMachine = { ...gyuri, max_job_fm: null }
  const slot = pickProductionSlot({
    cuttingFm: 8,
    machines: [openManual, gabb, sigma],
    loadByDay: new Map(),
    startDay: '2026-12-15',
    calendar: emptyCal
  })
  assert.equal(slot?.machine.id, 'b')
})

test('manual max_job_fm 30 takes a 25 fm job', () => {
  const slot = pickProductionSlot({
    cuttingFm: 25,
    machines: [{ ...gyuri, max_job_fm: 30 }, gabb, sigma],
    loadByDay: new Map(),
    startDay: '2026-12-15',
    calendar: emptyCal
  })
  assert.equal(slot?.machine.id, 'g')
})
