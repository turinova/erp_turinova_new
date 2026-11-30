import assert from 'node:assert/strict'
import { test } from 'node:test'

import { effectiveLunch } from './hours'

test('nap override nyer érvényes lunch párnál', () => {
  assert.deepEqual(
    effectiveLunch(
      { lunchStart: '12:00', lunchEnd: '13:00' },
      { lunchStart: '12:00', lunchEnd: '12:30' }
    ),
    { lunchStart: '12:00', lunchEnd: '13:00' }
  )
})

test('nap null → dolgozó alap', () => {
  assert.deepEqual(
    effectiveLunch(
      { lunchStart: null, lunchEnd: null },
      { lunchStart: '12:00', lunchEnd: '12:30' }
    ),
    { lunchStart: '12:00', lunchEnd: '12:30' }
  )
})

test('nap hiányzik → dolgozó alap', () => {
  assert.deepEqual(
    effectiveLunch(undefined, { lunchStart: '12:00', lunchEnd: '12:30' }),
    { lunchStart: '12:00', lunchEnd: '12:30' }
  )
})

test('nap és dolgozó is üres → nincs levonás', () => {
  assert.deepEqual(
    effectiveLunch(
      { lunchStart: null, lunchEnd: null },
      { lunchStart: null, lunchEnd: null }
    ),
    { lunchStart: null, lunchEnd: null }
  )
})

test('hiányos nap lunch (csak start) → követi az alapot', () => {
  assert.deepEqual(
    effectiveLunch(
      { lunchStart: '12:00', lunchEnd: null },
      { lunchStart: '12:00', lunchEnd: '12:30' }
    ),
    { lunchStart: '12:00', lunchEnd: '12:30' }
  )
})

test('érvénytelen nap lunch (end <= start) → követi az alapot', () => {
  assert.deepEqual(
    effectiveLunch(
      { lunchStart: '12:30', lunchEnd: '12:00' },
      { lunchStart: '12:00', lunchEnd: '12:30' }
    ),
    { lunchStart: '12:00', lunchEnd: '12:30' }
  )
})
