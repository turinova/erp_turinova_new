import { resolveCutMachineProfile } from '@/lib/opti/machine-profile'

export type SzabasDefaultMachineOption = {
  id: string
  name: string
  machine_type: 'manual' | 'auto'
  cut_controller?: 'sigma' | 'gabbiani' | null
  cut_settings?: Record<string, unknown> | null
}

/** Ugyanaz a lista, mint a szabástérkép gépválasztója. */
export function listSzabasCutMachineIds(
  machines: SzabasDefaultMachineOption[]
): string[] {
  const withProfile = machines.filter(
    (m) => resolveCutMachineProfile(m) != null
  )
  const manual = machines.filter(
    (m) =>
      m.machine_type === 'manual' ||
      (m.cut_controller !== 'sigma' && m.cut_controller !== 'gabbiani')
  )
  const byId = new Set<string>()
  for (const m of [...withProfile, ...manual]) byId.add(m.id)
  return [...byId]
}

/** production_machine → legnagyobb kiadású terv gépe → lista első. */
export function pickSzabasDefaultMachineId(opts: {
  productionMachineId: string | null | undefined
  cutMachineIds: string[]
  plans: Array<{ machine_id: string; kiadas: number }>
}): string | null {
  const allowed = new Set(opts.cutMachineIds)
  const prod = opts.productionMachineId?.trim() || ''
  if (prod && allowed.has(prod)) return prod
  if (opts.plans.length) {
    const best = [...opts.plans].sort((a, b) => {
      const dk = (Number(b.kiadas) || 0) - (Number(a.kiadas) || 0)
      if (dk !== 0) return dk
      return String(a.machine_id).localeCompare(String(b.machine_id))
    })[0]
    const pref = best ? String(best.machine_id) : ''
    if (pref && allowed.has(pref)) return pref
  }
  return opts.cutMachineIds[0] ?? null
}
