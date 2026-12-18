/**
 * Turinova Gyártásba adás DB-pipeline — tiszta orchesztráció (tesztelhető).
 * Mentés (opcionális) → atomi kiadás+assign.
 * Ha bármely lépés bukik: nincs új kiadás-snapshot a caller felelőssége szerint
 * (atomi RPC), státusz ordered marad.
 */

export type PipelineDbOk = {
  ok: true
  kiadas: number
  uj: boolean
  verzio: number
  barcode: string
}

export type AtomicKiadasAssignOk = {
  ok: true
  kiadas: number
  uj: boolean
  /** RPC-ből (rendeles_vonalkod a tranzakcióban). */
  barcode?: string
}

export type PipelineDbFail = {
  ok: false
  step: 'save' | 'prepare' | 'kiadas_assign'
  message: string
}

export type GyartasbaDbPipelineDeps = {
  /** Dirty esetén mentés. Ha nincs dirty → { ok: true }. */
  saveIfNeeded: () => Promise<{ ok: true } | { ok: false; message: string }>
  /**
   * Vonalkód + plan beágyazás (verzió nőhet).
   * Nem hoz létre kiadás-snapshotot.
   */
  prepareKiadas: () => Promise<
    | { ok: true; verzio: number; barcode: string; planId: string }
    | { ok: false; message: string }
  >
  /**
   * Atomi RPC: kiadás-snapshot + quote assign.
   * Fail → DB tranzakció rollback, nincs új snapshot.
   */
  kiadasAndAssignAtomic: (input: {
    planId: string
    verzio: number
  }) => Promise<AtomicKiadasAssignOk | { ok: false; message: string }>
}

export async function runGyartasbaDbPipeline(
  deps: GyartasbaDbPipelineDeps
): Promise<PipelineDbOk | PipelineDbFail> {
  const saved = await deps.saveIfNeeded()
  if (!saved.ok) {
    return { ok: false, step: 'save', message: saved.message }
  }

  const prepared = await deps.prepareKiadas()
  if (!prepared.ok) {
    return { ok: false, step: 'prepare', message: prepared.message }
  }

  const atomic = await deps.kiadasAndAssignAtomic({
    planId: prepared.planId,
    verzio: prepared.verzio
  })
  if (!atomic.ok) {
    return { ok: false, step: 'kiadas_assign', message: atomic.message }
  }

  return {
    ok: true,
    kiadas: atomic.kiadas,
    uj: atomic.uj,
    verzio: prepared.verzio,
    // Prefer RPC barcode (atomi); prepare lehet üres, ha deferelve volt.
    barcode: (atomic.barcode || prepared.barcode || '').trim()
  }
}
