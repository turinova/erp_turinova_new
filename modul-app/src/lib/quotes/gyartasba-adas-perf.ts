/**
 * Gyártásba adás időmérés (T0–T8).
 * Konzol + window.__turinovaLastGyartasbaPerf — baseline / regresszió.
 * Nincs UI, nincs PII.
 */

export const GYARTASBA_PERF_MARKS = [
  't0_confirm',
  't1_save',
  't2_db',
  't3_list',
  't4_export',
  't5_folder',
  't6_print',
  't7_toast',
  't8_done'
] as const

export type GyartasbaPerfMark = (typeof GYARTASBA_PERF_MARKS)[number]

export type GyartasbaPerfSummary = {
  kind: 'gyartasba' | 'ujra_kiadas'
  marks: Partial<Record<GyartasbaPerfMark, number>>
  /** Eltelt ms t0-tól. */
  fromT0: Partial<Record<GyartasbaPerfMark, number>>
  /** Szakasz ms (előző mark → ez). */
  spans: Record<string, number>
  untilFolderMs: number | null
  folderOnlyMs: number | null
  totalMs: number | null
}

type Session = {
  kind: GyartasbaPerfSummary['kind']
  t0: number
  marks: Partial<Record<GyartasbaPerfMark, number>>
}

let session: Session | null = null

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now()
  }
  return Date.now()
}

function perfMark(name: string) {
  try {
    performance.mark?.(name)
  } catch {
    /* ignore */
  }
}

export function gyartasbaPerfStart(
  kind: GyartasbaPerfSummary['kind'] = 'gyartasba'
): void {
  const t0 = nowMs()
  session = { kind, t0, marks: { t0_confirm: t0 } }
  perfMark('gyartasba:t0_confirm')
}

export function gyartasbaPerfMark(mark: GyartasbaPerfMark): void {
  if (!session) return
  if (session.marks[mark] != null) return
  session.marks[mark] = nowMs()
  perfMark(`gyartasba:${mark}`)
}

function span(
  marks: Partial<Record<GyartasbaPerfMark, number>>,
  from: GyartasbaPerfMark,
  to: GyartasbaPerfMark
): number | null {
  const a = marks[from]
  const b = marks[to]
  if (a == null || b == null) return null
  return Math.round(b - a)
}

export function buildGyartasbaPerfSummary(
  kind: GyartasbaPerfSummary['kind'],
  marks: Partial<Record<GyartasbaPerfMark, number>>
): GyartasbaPerfSummary {
  const t0 = marks.t0_confirm
  const fromT0: GyartasbaPerfSummary['fromT0'] = {}
  if (t0 != null) {
    for (const m of GYARTASBA_PERF_MARKS) {
      const t = marks[m]
      if (t != null) fromT0[m] = Math.round(t - t0)
    }
  }
  const spans: Record<string, number> = {}
  const pairs: [string, GyartasbaPerfMark, GyartasbaPerfMark][] = [
    ['save', 't0_confirm', 't1_save'],
    ['db', 't1_save', 't2_db'],
    ['list', 't2_db', 't3_list'],
    ['export', 't3_list', 't4_export'],
    ['folder', 't4_export', 't5_folder'],
    ['print', 't5_folder', 't6_print'],
    ['toast', 't6_print', 't7_toast'],
    ['done', 't7_toast', 't8_done']
  ]
  for (const [name, from, to] of pairs) {
    const ms = span(marks, from, to)
    if (ms != null) spans[name] = ms
  }
  return {
    kind,
    marks: { ...marks },
    fromT0,
    spans,
    untilFolderMs: span(marks, 't0_confirm', 't4_export'),
    folderOnlyMs: span(marks, 't4_export', 't5_folder'),
    totalMs: span(marks, 't0_confirm', 't7_toast')
  }
}

export function gyartasbaPerfFinish(): GyartasbaPerfSummary | null {
  if (!session) return null
  if (session.marks.t8_done == null) {
    session.marks.t8_done = nowMs()
    perfMark('gyartasba:t8_done')
  }
  const summary = buildGyartasbaPerfSummary(session.kind, session.marks)
  session = null

  if (typeof console !== 'undefined') {
    console.info('[gyartasba-perf]', {
      kind: summary.kind,
      untilFolderMs: summary.untilFolderMs,
      folderOnlyMs: summary.folderOnlyMs,
      totalMs: summary.totalMs,
      spans: summary.spans,
      fromT0: summary.fromT0
    })
  }
  if (typeof window !== 'undefined') {
    ;(
      window as unknown as {
        __turinovaLastGyartasbaPerf?: GyartasbaPerfSummary
      }
    ).__turinovaLastGyartasbaPerf = summary
  }
  return summary
}

/** Teszt: session törlés. */
export function gyartasbaPerfResetForTest(): void {
  session = null
}
