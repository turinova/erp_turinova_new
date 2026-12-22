/** Gyártásba adás dialógus: melyik gép legyen a selectben megnyitáskor. */

export function resolveAssignDialogMachineId(opts: {
  isEdit: boolean
  existingMachineId: string | null | undefined
  screenMachineId: string | null | undefined
  machineIds: string[]
}): string {
  const allowed = new Set(opts.machineIds)
  if (opts.isEdit) {
    const existing = opts.existingMachineId?.trim() || ''
    if (existing && allowed.has(existing)) return existing
    return opts.machineIds[0] ?? ''
  }
  const screen = opts.screenMachineId?.trim() || ''
  if (screen && allowed.has(screen)) return screen
  return opts.machineIds[0] ?? ''
}

/** Szabástérkép topbar gépe: az L1c javaslat a selectet megnyitáskor nem írja felül. */
export function keepScreenMachineOnSuggest(
  screenMachineId: string | null | undefined,
  machineIds: string[]
): boolean {
  const screen = screenMachineId?.trim() || ''
  return Boolean(screen && machineIds.includes(screen))
}
