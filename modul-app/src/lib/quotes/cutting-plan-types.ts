import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'

export type CuttingPlanRow = {
  id: string
  tenant_id: string
  quote_id: string
  machine_id: string
  verzio: number
  kiadas: number
  motor_verzio: string
  panels_fingerprint: string
  tartalom_hash: string
  plan: SzabasSavedPlan
  csoportok: Record<string, Csoport[]>
  alap_plan: SzabasSavedPlan
  source: 'optimize' | 'manual'
  saved_by: string | null
  created_at: string
  updated_at: string
  /** Utolsó sikeres gépre írás. */
  gepre_kuldve_at: string | null
  gepre_kuldve_kiadas: number | null
  gepre_kuldve_machine_name: string | null
  gepre_kuldve_machine_id: string | null
  /** Kiküldött fájlok: [{ name, role }]. */
  gepre_kuldve_files: GepreKuldveFileEntry[] | null
  gepre_torles_pending_files: string[] | null
  gepre_torles_pending_machine_name: string | null
  gepre_torles_pending_at: string | null
}

export type GepreKuldveFileEntry = {
  name: string
  role: 'program' | 'list'
}

/** Ajánlat adatlap: legutóbbi sikeres kiküldés (quote-szinten). */
export type QuoteGepreKuldveInfo = {
  at: string
  machineId: string
  machineName: string
  /** Melyik kiadás ment a gépre. */
  sentKiadas: number
  /** A terv aktuális kiadása — ha nagyobb, „Újra küldendő”. */
  planKiadas: number
}

/** Tartós figyelmeztetés: régi gép fájljai nem törölhetők. */
export type QuoteGepreTorlesPending = {
  planMachineId: string
  machineName: string
  files: string[]
  at: string
}

export type LoadCuttingPlanResult =
  | { ok: true; row: CuttingPlanRow }
  | { ok: false; code: 'not_found' | 'auth' | 'db'; message: string }

export type SaveCuttingPlanResult =
  | {
      ok: true
      id: string
      verzio: number
      kiadas: number
      tartalomHash: string
      panelsFingerprint: string
      savedAt: string
      /** Azonos tartalom_hash — nem nőtt a verzio. */
      unchanged?: boolean
    }
  | {
      ok: false
      code:
        | 'auth'
        | 'db'
        | 'status'
        | 'conflict'
        | 'validation'
        | 'warnings_need_confirm'
        | 'size'
      message: string
    }
