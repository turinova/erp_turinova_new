/** Szabástérkép primary: az utolsó kiadás a load válaszából jön, nem a listából. */

export type KiadasInfoAllapot = 'loading' | 'ready' | 'error'

export type LatestKiadas = {
  kiadas: number
  tartalomHash: string
}

export function szabasUjraKiadasNeeded(input: {
  quoteStatus: string
  hasSavedPlan: boolean
  dirty: boolean
  kiadasInfo: KiadasInfoAllapot
  planHash: string | null
  latestKiadas: LatestKiadas | null
}): boolean {
  if (input.quoteStatus !== 'in_production' || !input.hasSavedPlan) return false
  if (input.kiadasInfo !== 'ready') return false
  if (input.dirty) return true
  if (!input.latestKiadas || input.latestKiadas.kiadas < 1) return true
  return input.planHash !== input.latestKiadas.tartalomHash
}

/** in_production: a kiadásinfó még nincs meg, a primary maradjon Munkalap. */
export function szabasKiadasPrimaryVar(input: {
  quoteStatus: string
  persistEnabled: boolean
  kiadasInfo: KiadasInfoAllapot
}): boolean {
  return (
    input.persistEnabled &&
    input.quoteStatus === 'in_production' &&
    input.kiadasInfo !== 'ready'
  )
}

export function szabasKiadasValaszErvenyes(input: {
  cancelled: boolean
  requestGen: number
  currentGen: number
  requestMachineId: string
  currentMachineId: string | null
}): boolean {
  return (
    !input.cancelled &&
    input.requestGen === input.currentGen &&
    input.requestMachineId === input.currentMachineId
  )
}

/** Azonos kiadás, ugyanazon a mentett rendelésgépen: ne írjuk felül a mappát. */
export function szabasUjrakiadasKihagyMappa(input: {
  uj: boolean
  rendelesGepId: string | null
  kivalasztottGepId: string
}): boolean {
  return (
    !input.uj &&
    Boolean(input.rendelesGepId) &&
    input.rendelesGepId === input.kivalasztottGepId
  )
}
