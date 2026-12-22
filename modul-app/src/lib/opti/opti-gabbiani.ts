/**
 * Opti / kiosk árazás alapgépe: aktív Gabbiani, kisebb priority nyer.
 */

import {
  resolveCutMachineProfile,
  type CutMachineProfile
} from '@/lib/opti/machine-profile'
import type { CsikBeallitas } from '@/lib/opti/engine/csikok'

export type OptiGabbianiMachine = {
  id: string
  name: string
  priority?: number | null
  cut_controller?: string | null
  cut_settings?: unknown
  active?: boolean | null
}

export const OPTI_GABBIANI_HIANYZIK =
  'Nincs aktív Gabbiani gép. Add hozzá a gyártási gépekhez.'

export const OPTI_GABBIANI_HIANYZIK_PARTNER =
  'A kapcsolt cégnél nincs aktív Gabbiani gép. Az optimalizáláshoz a cégnek kell ilyen gépet beállítania.'

export function pickDefaultGabbiani<T extends OptiGabbianiMachine>(
  machines: T[]
): T | null {
  const list = machines.filter(
    (m) => m.cut_controller === 'gabbiani' && m.active !== false
  )
  list.sort((a, b) => {
    const pa = a.priority ?? 999
    const pb = b.priority ?? 999
    if (pa !== pb) return pa - pb
    return a.name.localeCompare(b.name, 'hu')
  })
  return list[0] ?? null
}

export function optiGabbianiProfile(
  machines: OptiGabbianiMachine[],
  workshopCsikok?: CsikBeallitas | null
): CutMachineProfile | null {
  const machine = pickDefaultGabbiani(machines)
  if (!machine) return null
  return resolveCutMachineProfile(
    {
      id: machine.id,
      name: machine.name,
      cut_controller: 'gabbiani'
    },
    machine.cut_settings,
    workshopCsikok
  )
}
