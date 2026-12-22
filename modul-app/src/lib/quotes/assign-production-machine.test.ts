import { describe, expect, it } from 'vitest'

import {
  keepScreenMachineOnSuggest,
  resolveAssignDialogMachineId
} from '@/lib/quotes/assign-production-machine'

const ids = ['gabbiani', 'sigma', 'gyuri']

describe('resolveAssignDialogMachineId', () => {
  it('ordered + topbar Sigma → Sigma', () => {
    expect(
      resolveAssignDialogMachineId({
        isEdit: false,
        existingMachineId: null,
        screenMachineId: 'sigma',
        machineIds: ids
      })
    ).toBe('sigma')
  })

  it('ordered, nincs topbar → lista első', () => {
    expect(
      resolveAssignDialogMachineId({
        isEdit: false,
        existingMachineId: null,
        screenMachineId: null,
        machineIds: ids
      })
    ).toBe('gabbiani')
  })

  it('módosítás: a kiosztott gép marad, nem a topbar', () => {
    expect(
      resolveAssignDialogMachineId({
        isEdit: true,
        existingMachineId: 'gyuri',
        screenMachineId: 'sigma',
        machineIds: ids
      })
    ).toBe('gyuri')
  })
})

describe('keepScreenMachineOnSuggest', () => {
  it('érvényes topbar gépnél a javaslat nem vált gépet', () => {
    expect(keepScreenMachineOnSuggest('sigma', ids)).toBe(true)
    expect(keepScreenMachineOnSuggest(null, ids)).toBe(false)
    expect(keepScreenMachineOnSuggest('nincs', ids)).toBe(false)
  })
})
