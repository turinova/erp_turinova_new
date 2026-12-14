import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  addWorkdaysYmd,
  computePlannedReadyYmd,
  computeReadyEtaYmd,
  signedWorkdayDiff,
  workdaysBetween,
  effectivePromisedReadyYmd,
  isPromiseOverdue,
  readyOffsetWorkdays
} from './production-eta'

test('readyOffsetWorkdays ladder', () => {
  assert.equal(readyOffsetWorkdays(30, false), 1)
  assert.equal(readyOffsetWorkdays(80, false), 2)
  assert.equal(readyOffsetWorkdays(45, true), 2)
  assert.equal(readyOffsetWorkdays(80, true), 3)
  assert.equal(readyOffsetWorkdays(200, true), 4)
})

test('computePlannedReadyYmd with holiday calendar', () => {
  const cal = new Map([
    ['2026-12-21', 'company'],
    ['2026-12-22', 'company'],
    ['2026-12-23', 'company'],
    ['2026-12-24', 'relocated_rest'],
    ['2026-12-25', 'national'],
    ['2026-12-26', 'national']
  ])
  // Fri Dec 18 + 2 WD with closure → should skip to Jan after holidays if more days
  // Dec 18 Fri +1 = skip weekend + company → next workday after Dec 18
  // Without Jan days: Dec 18 + 1 WD = Dec 19? Dec 19 Sat skip, 20 Sun, 21 company... 
  // empty after Dec 26: Dec 28 would be workday without calendar entry
  const ready = computePlannedReadyYmd({
    productionDate: '2026-12-18',
    fm: 45,
    hasEdge: true,
    calendar: cal
  })
  // +2 WD from Fri 18: first WD = Mon? 21 company, 22 company, 23 company, 24 rest, 25-26 nat, 28 Mon, 29 Tue → 28 and 29
  assert.equal(ready, '2026-12-29')
})

test('effectivePromised prefers planned_ready_date', () => {
  assert.equal(
    effectivePromisedReadyYmd({
      productionDate: '2026-12-15',
      plannedReadyDate: '2026-12-20',
      fm: 40,
      hasEdge: true
    }),
    '2026-12-20'
  )
})

test('isPromiseOverdue', () => {
  assert.equal(isPromiseOverdue('2026-12-13', '2026-12-14'), true)
  assert.equal(isPromiseOverdue('2026-12-14', '2026-12-14'), false)
  assert.equal(isPromiseOverdue(null, '2026-12-14'), false)
})

test('addWorkdaysYmd n=0 returns same day', () => {
  assert.equal(addWorkdaysYmd('2026-12-15', 0), '2026-12-15')
})

const xmas = new Map([
  ['2026-12-24', 'national'],
  ['2026-12-25', 'national'],
  ['2026-12-26', 'national'],
  ['2026-12-31', 'company'],
  ['2027-01-01', 'national']
])

test('workdaysBetween / signedWorkdayDiff', () => {
  assert.equal(workdaysBetween('2026-12-14', '2026-12-15'), 1)
  assert.equal(workdaysBetween('2026-12-14', '2026-12-16'), 2)
  assert.equal(workdaysBetween('2026-12-18', '2026-12-21'), 1)
  assert.equal(workdaysBetween('2026-12-15', '2026-12-15'), 0)
  assert.equal(signedWorkdayDiff('2026-12-17', '2026-12-15'), -2)
  assert.equal(signedWorkdayDiff('2026-12-15', '2026-12-16'), 1)
})

test('computeReadyEtaYmd: manual = ladder only', () => {
  assert.equal(
    computeReadyEtaYmd({
      productionDate: '2026-12-15',
      fm: 10,
      hasEdge: true,
      machineType: 'manual',
      slipWorkdays: 2,
      todayYmd: '2026-12-14'
    }),
    '2026-12-17'
  )
})

test('computeReadyEtaYmd: auto next day = ladder + slip', () => {
  assert.equal(
    computeReadyEtaYmd({
      productionDate: '2026-12-15',
      fm: 100,
      hasEdge: true,
      machineType: 'auto',
      slipWorkdays: 1,
      todayYmd: '2026-12-14'
    }),
    '2026-12-21'
  )
})

test('computeReadyEtaYmd: auto ≥2 WD ahead gets +1', () => {
  assert.equal(
    computeReadyEtaYmd({
      productionDate: '2026-12-16',
      fm: 50,
      hasEdge: true,
      machineType: 'auto',
      slipWorkdays: 0,
      todayYmd: '2026-12-14'
    }),
    '2026-12-21'
  )
})

test('computeReadyEtaYmd skips Christmas', () => {
  assert.equal(
    computeReadyEtaYmd({
      productionDate: '2026-12-22',
      fm: 40,
      hasEdge: true,
      machineType: 'manual',
      slipWorkdays: 0,
      todayYmd: '2026-12-21',
      calendar: xmas
    }),
    '2026-12-28'
  )
})
