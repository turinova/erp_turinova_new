/**
 * Gépfájl küldés helyi mappákba (File System Access API).
 * Programok előbb (verify), lista utoljára. Más fájlt nem töröl / nem módosít
 * (kivéve próba: turinova_proba.txt).
 */

import type { CutMachineKind } from '@/lib/opti/machine-profile'
import type { ExportFile } from '@/lib/opti/szabas-plan'

export const PROBE_FILE_NAME = 'turinova_proba.txt'

/** Engedély-lekérdezés / fájlművelet: ha a JS szál fut, ennyi után ZIP. */
export const MAPPA_MUVELET_MS = 3000
/** requestPermission: a felhasználó dönt. */
export const MAPPA_ENGEDELY_KERES_MS = 60_000
/** Egy fájl írása / olvasása lassú, de élő megosztáson. */
export const MAPPA_IRAS_MS = 15_000

export const MAPPA_ELERHETETLEN =
  'A gép mappája nem érhető el'

export function withFsaTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label = MAPPA_ELERHETETLEN
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(label))
    }, ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      }
    )
  })
}

export type FolderRole = 'program' | 'list'

export type MachineFolderExpectations = {
  kind: CutMachineKind
  /** Várt mappa név (case-insensitive). */
  folderName: string
  /** Legalább egy ilyen kiterjesztésű fájl erősíti a választást. */
  sampleExt: string
}

export function folderExpectations(
  kind: CutMachineKind
): { program: MachineFolderExpectations; list: MachineFolderExpectations } {
  if (kind === 'sigma') {
    return {
      program: { kind, folderName: 'prg', sampleExt: '.012' },
      list: { kind, folderName: 'lst', sampleExt: '.012' }
    }
  }
  return {
    program: { kind, folderName: 'xPrg', sampleExt: '.xprg' },
    list: { kind, folderName: 'xMix', sampleExt: '.xmix' }
  }
}

/** ZIP path → program / lista. */
export function classifyExportPath(path: string): FolderRole | null {
  const p = path.replace(/^\/+/, '').replace(/\\/g, '/').toLowerCase()
  if (p.startsWith('prg/') || p.startsWith('xprg/')) return 'program'
  if (p.startsWith('lst/') || p.startsWith('xmix/')) return 'list'
  return null
}

export function exportFileBaseName(path: string): string {
  const p = path.replace(/^\/+/, '').replace(/\\/g, '/')
  const i = p.lastIndexOf('/')
  return i >= 0 ? p.slice(i + 1) : p
}

export type SentExportFileEntry = {
  name: string
  role: FolderRole
}

/** ExportFile[] → pontos basename + role (DB / törlés). */
export function exportFilesToSentEntries(
  files: ExportFile[]
): SentExportFileEntry[] {
  const out: SentExportFileEntry[] = []
  for (const f of files) {
    const role = classifyExportPath(f.nev)
    if (!role) continue
    const name = exportFileBaseName(f.nev).trim()
    if (!name) continue
    out.push({ name, role })
  }
  return out
}

/**
 * Best-effort törlés: hiányzó fájl = OK.
 * Bármely tényleges hiba → failed listába.
 */
export async function removeExportFilesFromDirs(
  entries: SentExportFileEntry[],
  dirs: { program: DirAdapter; list: DirAdapter }
): Promise<{ removed: string[]; failed: string[] }> {
  const removed: string[] = []
  const failed: string[] = []
  for (const e of entries) {
    const dir = e.role === 'program' ? dirs.program : dirs.list
    try {
      const existing = await dir.readFileBytes(e.name)
      if (!existing) {
        removed.push(e.name)
        continue
      }
      await dir.removeFile(e.name)
      const still = await dir.readFileBytes(e.name)
      if (still) {
        failed.push(e.name)
      } else {
        removed.push(e.name)
      }
    } catch {
      failed.push(e.name)
    }
  }
  return { removed, failed }
}

export function toExportBytes(content: string | Uint8Array): Uint8Array {
  if (content instanceof Uint8Array) return content
  return new TextEncoder().encode(content)
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

/** Tesztelhető mappa-absztrakció (böngésző handle vagy mock). */
export type DirAdapter = {
  name: string
  listFileNames: () => Promise<string[]>
  readFileBytes: (name: string) => Promise<Uint8Array | null>
  writeFileBytes: (name: string, data: Uint8Array) => Promise<void>
  removeFile: (name: string) => Promise<void>
}

export function warnFolderChoice(
  dirName: string,
  existingNames: string[],
  expected: MachineFolderExpectations
): string | null {
  const nameOk =
    dirName.localeCompare(expected.folderName, undefined, {
      sensitivity: 'accent'
    }) === 0
  const ext = expected.sampleExt.toLowerCase()
  const hasSample = existingNames.some((n) => n.toLowerCase().endsWith(ext))
  if (nameOk) return null
  if (hasSample) {
    return `A mappa neve „${dirName}”, várt: „${expected.folderName}” — de van ${expected.sampleExt} fájl.`
  }
  return `A mappa neve „${dirName}”, várt: „${expected.folderName}”, és nincs ${expected.sampleExt} fájl sem.`
}

export async function probeDirectory(dir: DirAdapter): Promise<void> {
  const content = `Turinova próba ${new Date().toISOString()}\n`
  const bytes = new TextEncoder().encode(content)
  await dir.writeFileBytes(PROBE_FILE_NAME, bytes)
  const back = await dir.readFileBytes(PROBE_FILE_NAME)
  if (!back || !bytesEqual(back, bytes)) {
    try {
      await dir.removeFile(PROBE_FILE_NAME)
    } catch {
      /* ignore */
    }
    throw new Error('A próbaírás visszaolvasása sikertelen.')
  }
  await dir.removeFile(PROBE_FILE_NAME)
}

export type WriteExportResult = {
  written: number
  skippedSame: number
  programCount: number
  listCount: number
}

/** Egyszerre ennyi fájlművelet fut egy mappában (hálózati mappánál a késleltetés a szűk keresztmetszet). */
export const MAPPA_PARHUZAM = 5

/** Korlátozott párhuzamosság. Az első hiba után új elemet nem indít; a hibát továbbdobja. */
export async function poolban<T>(
  elemek: T[],
  max: number,
  fn: (elem: T) => Promise<void>
): Promise<void> {
  let kov = 0
  let hiba: unknown = null
  const dolgozo = async () => {
    while (hiba === null && kov < elemek.length) {
      const e = elemek[kov++]!
      try {
        await fn(e)
      } catch (err) {
        if (hiba === null) hiba = err
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(max, elemek.length || 1)) }, dolgozo)
  )
  if (hiba !== null) throw hiba
}

/**
 * Programfájlok → verify → lista. Eltérő létező fájlnál megáll, lista nem íródik.
 * Előellenőrzés minden fájlra írás előtt: eltérő létező fájlnál egy fájl sem íródik ki.
 * A programok egymással párhuzamosan (max MAPPA_PARHUZAM), a lista csak akkor indul,
 * ha minden program visszaellenőrzése sikerült.
 */
export async function writeExportFilesToDirs(
  files: ExportFile[],
  dirs: { program: DirAdapter; list: DirAdapter },
  opts: { parhuzam?: number } = {}
): Promise<WriteExportResult> {
  const programs: { name: string; data: Uint8Array }[] = []
  const lists: { name: string; data: Uint8Array }[] = []
  for (const f of files) {
    const role = classifyExportPath(f.nev)
    if (!role) {
      throw new Error(`Ismeretlen gépfájl útvonal: ${f.nev}`)
    }
    const item = {
      name: exportFileBaseName(f.nev),
      data: toExportBytes(f.tartalom)
    }
    if (role === 'program') programs.push(item)
    else lists.push(item)
  }
  if (!programs.length) {
    throw new Error('Nincs programfájl a küldéshez.')
  }
  const parhuzam = Math.max(1, opts.parhuzam ?? MAPPA_PARHUZAM)

  let written = 0
  let skippedSame = 0

  type Elem = { name: string; data: Uint8Array; kihagy?: boolean }

  async function ellenoriz(dir: DirAdapter, e: Elem): Promise<void> {
    const existing = await dir.readFileBytes(e.name)
    if (!existing) return
    if (bytesEqual(existing, e.data)) {
      e.kihagy = true
      skippedSame += 1
      return
    }
    throw new Error(
      `Létező, eltérő tartalmú fájl — nem írom felül: ${e.name}`
    )
  }

  async function writeOne(dir: DirAdapter, e: Elem): Promise<void> {
    if (e.kihagy) return
    const { name, data } = e
    await dir.writeFileBytes(name, data)
    const back = await dir.readFileBytes(name)
    if (!back || !bytesEqual(back, data)) {
      throw new Error(
        'Nem sikerült, a gépen nincs indítható munka. (Visszaolvasás hibás.)'
      )
    }
    written += 1
  }

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  try {
    const pElemek: Elem[] = programs.map((p) => ({ ...p }))
    const lElemek: Elem[] = lists.map((l) => ({ ...l }))
    await Promise.all([
      poolban(pElemek, parhuzam, (e) => ellenoriz(dirs.program, e)),
      poolban(lElemek, parhuzam, (e) => ellenoriz(dirs.list, e))
    ])
    await poolban(pElemek, parhuzam, (e) => writeOne(dirs.program, e))
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now()
    await poolban(lElemek, parhuzam, (e) => writeOne(dirs.list, e))
    const t2 = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (typeof console !== 'undefined') {
      console.debug(
        `[gepre-iras] ${programs.length} program ${Math.round(t1 - t0)} ms, ${lists.length} lista ${Math.round(t2 - t1)} ms (párhuzam ${parhuzam})`
      )
    }
  } catch (e) {
    if (
      e instanceof Error &&
      e.message.startsWith('Nem sikerült, a gépen nincs indítható munka')
    ) {
      throw e
    }
    if (
      e instanceof Error &&
      e.message.startsWith('Létező, eltérő tartalmú')
    ) {
      throw e
    }
    throw new Error(
      e instanceof Error
        ? `Nem sikerült, a gépen nincs indítható munka. (${e.message})`
        : 'Nem sikerült, a gépen nincs indítható munka.'
    )
  }

  return {
    written,
    skippedSame,
    programCount: programs.length,
    listCount: lists.length
  }
}

export type MappaHandlek = {
  program: FileSystemDirectoryHandle
  list: FileSystemDirectoryHandle
}

/**
 * A két mappa engedélye sorban: program, majd lista.
 * A kattintás kezelőjében, már meglévő handle-ökkel kell meghívni.
 */
export async function mappaEngedelySorban(m: MappaHandlek): Promise<boolean> {
  try {
    if (!(await ensureDirPermission(m.program))) return false
    return await ensureDirPermission(m.list)
  } catch {
    return false
  }
}

export function canUseDirectoryPicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown })
      .showDirectoryPicker === 'function'
  )
}

export type DirPermissionState =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'unsupported'

type DirPermissionHandle = FileSystemDirectoryHandle & {
  queryPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>
}

/**
 * Csak lekérdezés — betöltéskor / effectben használd.
 * Újraindítás után tipikusan `prompt` (gesture kell a requesthez).
 */
export async function queryDirPermission(
  handle: FileSystemDirectoryHandle
): Promise<DirPermissionState> {
  const opts = { mode: 'readwrite' as const }
  const q = handle as DirPermissionHandle
  if (typeof q.queryPermission !== 'function') return 'unsupported'
  try {
    const state = await withFsaTimeout(
      q.queryPermission(opts),
      MAPPA_MUVELET_MS
    )
    if (state === 'granted') return 'granted'
    if (state === 'denied') return 'denied'
    return 'prompt'
  } catch {
    return 'denied'
  }
}

/**
 * User gesture mellett (kattintás): query → ha kell, requestPermission.
 * Kiküldés / próbaírás / Engedélyezés gomb.
 */
export async function ensureDirPermission(
  handle: FileSystemDirectoryHandle
): Promise<boolean> {
  const opts = { mode: 'readwrite' as const }
  const q = handle as DirPermissionHandle
  if (typeof q.queryPermission === 'function') {
    try {
      if (
        (await withFsaTimeout(q.queryPermission(opts), MAPPA_MUVELET_MS)) ===
        'granted'
      ) {
        return true
      }
    } catch {
      return false
    }
  }
  if (typeof q.requestPermission === 'function') {
    try {
      return (
        (await withFsaTimeout(
          q.requestPermission(opts),
          MAPPA_ENGEDELY_KERES_MS
        )) === 'granted'
      )
    } catch {
      return false
    }
  }
  return true
}

export async function pickDirectory(): Promise<FileSystemDirectoryHandle> {
  if (!canUseDirectoryPicker()) {
    throw new Error('Ez a böngésző nem tud mappát választani (Chrome/Edge + HTTPS kell).')
  }
  // @ts-expect-error File System Access API
  return window.showDirectoryPicker({ mode: 'readwrite' })
}

export function directoryHandleToAdapter(
  handle: FileSystemDirectoryHandle
): DirAdapter {
  return {
    name: handle.name,
    async listFileNames() {
      const names: string[] = []
      // @ts-expect-error async iterator
      const entries = handle.entries()
      const started = Date.now()
      for await (const [name, entry] of entries) {
        if (Date.now() - started > MAPPA_IRAS_MS) {
          throw new Error(MAPPA_ELERHETETLEN)
        }
        if (entry.kind === 'file') names.push(name)
      }
      return names
    },
    async readFileBytes(name: string) {
      try {
        const fh = await withFsaTimeout(
          handle.getFileHandle(name),
          MAPPA_IRAS_MS
        )
        const file = await withFsaTimeout(fh.getFile(), MAPPA_IRAS_MS)
        return new Uint8Array(
          await withFsaTimeout(file.arrayBuffer(), MAPPA_IRAS_MS)
        )
      } catch (e) {
        if (e instanceof Error && e.message === MAPPA_ELERHETETLEN) throw e
        return null
      }
    },
    async writeFileBytes(name: string, data: Uint8Array) {
      const fh = await withFsaTimeout(
        handle.getFileHandle(name, { create: true }),
        MAPPA_IRAS_MS
      )
      const w = await withFsaTimeout(fh.createWritable(), MAPPA_IRAS_MS)
      const ab = new ArrayBuffer(data.byteLength)
      new Uint8Array(ab).set(data)
      await withFsaTimeout(w.write(ab), MAPPA_IRAS_MS)
      await withFsaTimeout(w.close(), MAPPA_IRAS_MS)
    },
    async removeFile(name: string) {
      await withFsaTimeout(handle.removeEntry(name), MAPPA_IRAS_MS)
    }
  }
}

export function formatSendSuccess(opts: {
  machineLabel: string
  programCount: number
  at?: Date
}): string {
  const d = opts.at ?? new Date()
  const time = new Intl.DateTimeFormat('hu-HU', {
    timeZone: 'Europe/Budapest',
    hour: '2-digit',
    minute: '2-digit'
  }).format(d)
  const label = opts.machineLabel.trim()
  const declined =
    /^sigma$/i.test(label)
      ? 'Sigmára'
      : /^gabbiani$/i.test(label)
        ? 'Gabbianira'
        : `${label}ra`
  return `Kiküldve a ${declined}, ${time}, ${opts.programCount} program`
}

export function formatZipFallback(opts: { reason: string; zipName: string }): string {
  return `Nincs kiküldve a gépre (${opts.reason}). ZIP letöltve: ${opts.zipName}`
}
