import { describe, expect, it } from 'vitest'

import { pickSzabasDefaultMachineId } from '@/lib/quotes/szabas-default-machine'

describe('pickSzabasDefaultMachineId', () => {
  const cut = ['m-a', 'm-b', 'm-c']

  it('production_machine nyer', () => {
    expect(
      pickSzabasDefaultMachineId({
        productionMachineId: 'm-b',
        cutMachineIds: cut,
        plans: [{ machine_id: 'm-c', kiadas: 9 }]
      })
    ).toBe('m-b')
  })

  it('különben legnagyobb kiadású terv gépe', () => {
    expect(
      pickSzabasDefaultMachineId({
        productionMachineId: null,
        cutMachineIds: cut,
        plans: [
          { machine_id: 'm-a', kiadas: 1 },
          { machine_id: 'm-c', kiadas: 4 }
        ]
      })
    ).toBe('m-c')
  })

  it('nincs terv: lista első', () => {
    expect(
      pickSzabasDefaultMachineId({
        productionMachineId: null,
        cutMachineIds: cut,
        plans: []
      })
    ).toBe('m-a')
  })
})
