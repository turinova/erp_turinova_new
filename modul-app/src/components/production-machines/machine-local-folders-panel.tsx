'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { FolderOpen, ShieldCheck, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import type { CutMachineKind } from '@/lib/opti/machine-profile'
import {
  canUseDirectoryPicker,
  directoryHandleToAdapter,
  ensureDirPermission,
  folderExpectations,
  pickDirectory,
  probeDirectory,
  queryDirPermission,
  warnFolderChoice
} from '@/lib/opti/machine-folder-send'
import {
  clearMachineFolders,
  loadMachineFolders,
  saveMachineFolders
} from '@/lib/opti/machine-folder-store'

type MachineLocalFoldersPanelProps = {
  machineId: string
  kind: CutMachineKind
  disabled?: boolean
  /** Finder nyitva — a szülő Dialog ne záródjon / ne dismisseljen. */
  onPickingChange?: (picking: boolean) => void
  /** Ne rajzoljon felső border-t (3 oszlopos dialógus jobb panel). */
  bare?: boolean
}

type FolderUi = {
  name: string
  /** Mappa név / tartalom figyelmeztetés (nem permission). */
  warning: string | null
}

export function MachineLocalFoldersPanel({
  machineId,
  kind,
  disabled,
  onPickingChange,
  bare = false
}: MachineLocalFoldersPanelProps) {
  const shellClass = bare
    ? 'space-y-2'
    : 'space-y-2 border-t border-border pt-2'
  const expect = folderExpectations(kind)
  const [supported, setSupported] = useState(false)
  const [program, setProgram] = useState<FolderUi | null>(null)
  const [list, setList] = useState<FolderUi | null>(null)
  const [busy, setBusy] = useState(false)
  const [probeOk, setProbeOk] = useState<string | null>(null)
  const [pairSaved, setPairSaved] = useState(false)
  /** Mentett handle megvan, de írási jog gesture-t vár (újraindítás után). */
  const [needsPermission, setNeedsPermission] = useState(false)
  /** Handle érvénytelen / elutasítva — újra kell pickelni. */
  const [needsRepick, setNeedsRepick] = useState(false)
  const pendingProgram = useRef<FileSystemDirectoryHandle | null>(null)
  const pendingList = useRef<FileSystemDirectoryHandle | null>(null)
  const storedProgram = useRef<FileSystemDirectoryHandle | null>(null)
  const storedList = useRef<FileSystemDirectoryHandle | null>(null)

  const applyFromHandles = useCallback(
    async (
      programHandle: FileSystemDirectoryHandle,
      listHandle: FileSystemDirectoryHandle,
      opts?: { request?: boolean }
    ) => {
      const exp = folderExpectations(kind)
      storedProgram.current = programHandle
      storedList.current = listHandle

      const progState = opts?.request
        ? (await ensureDirPermission(programHandle))
          ? 'granted'
          : 'denied'
        : await queryDirPermission(programHandle)
      const listState = opts?.request
        ? (await ensureDirPermission(listHandle))
          ? 'granted'
          : 'denied'
        : await queryDirPermission(listHandle)

      const bothGranted =
        (progState === 'granted' || progState === 'unsupported') &&
        (listState === 'granted' || listState === 'unsupported')
      const anyDenied =
        progState === 'denied' || listState === 'denied'
      const anyPrompt =
        progState === 'prompt' || listState === 'prompt'

      if (bothGranted) {
        setNeedsPermission(false)
        setNeedsRepick(false)
        const progAd = directoryHandleToAdapter(programHandle)
        const listAd = directoryHandleToAdapter(listHandle)
        const progNames = await progAd.listFileNames().catch(() => [] as string[])
        const listNames = await listAd.listFileNames().catch(() => [] as string[])
        setProgram({
          name: programHandle.name,
          warning: warnFolderChoice(programHandle.name, progNames, exp.program)
        })
        setList({
          name: listHandle.name,
          warning: warnFolderChoice(listHandle.name, listNames, exp.list)
        })
        return
      }

      // Handle megvan — ne kérj új picket, csak engedélyt (gesture).
      setProgram({ name: programHandle.name, warning: null })
      setList({ name: listHandle.name, warning: null })
      if (anyDenied && !anyPrompt) {
        setNeedsPermission(false)
        setNeedsRepick(true)
      } else {
        setNeedsPermission(true)
        setNeedsRepick(false)
      }
    },
    [kind]
  )

  const refresh = useCallback(async () => {
    const row = await loadMachineFolders(machineId)
    if (row) {
      setPairSaved(true)
      pendingProgram.current = null
      pendingList.current = null
      await applyFromHandles(row.program, row.list)
      return
    }
    setPairSaved(false)
    setNeedsPermission(false)
    setNeedsRepick(false)
    storedProgram.current = null
    storedList.current = null
    // Nincs mentett pár: ne töröld a folyamatban lévő (pending) választást.
    if (pendingProgram.current || pendingList.current) {
      if (pendingProgram.current) {
        const h = pendingProgram.current
        const names = await directoryHandleToAdapter(h)
          .listFileNames()
          .catch(() => [] as string[])
        setProgram({
          name: h.name,
          warning: warnFolderChoice(
            h.name,
            names,
            folderExpectations(kind).program
          )
        })
      }
      if (pendingList.current) {
        const h = pendingList.current
        const names = await directoryHandleToAdapter(h)
          .listFileNames()
          .catch(() => [] as string[])
        setList({
          name: h.name,
          warning: warnFolderChoice(
            h.name,
            names,
            folderExpectations(kind).list
          )
        })
      }
      return
    }
    setProgram(null)
    setList(null)
  }, [machineId, kind, applyFromHandles])

  useEffect(() => {
    setSupported(canUseDirectoryPicker())
    pendingProgram.current = null
    pendingList.current = null
    storedProgram.current = null
    storedList.current = null
    setProgram(null)
    setList(null)
    setPairSaved(false)
    setProbeOk(null)
    setNeedsPermission(false)
    setNeedsRepick(false)
    void refresh()
  }, [machineId, kind]) // eslint-disable-line react-hooks/exhaustive-deps -- csak gép/kind váltáskor

  async function persistPair(
    programHandle: FileSystemDirectoryHandle,
    listHandle: FileSystemDirectoryHandle
  ) {
    await saveMachineFolders({
      machineId,
      program: programHandle,
      list: listHandle,
      programName: programHandle.name,
      listName: listHandle.name,
      updatedAt: new Date().toISOString()
    })
    pendingProgram.current = null
    pendingList.current = null
    storedProgram.current = programHandle
    storedList.current = listHandle
    setPairSaved(true)
    setNeedsPermission(false)
    setNeedsRepick(false)
  }

  async function handleReauthorize() {
    const prog = storedProgram.current
    const listH = storedList.current
    if (!prog || !listH) {
      toast.error('Nincs mentett mappa — válaszd ki újra.')
      setNeedsRepick(true)
      return
    }
    setBusy(true)
    setProbeOk(null)
    try {
      await applyFromHandles(prog, listH, { request: true })
      // applyFromHandles frissíti needsPermission / needsRepick
      const stillNeeds =
        !(await ensureDirPermission(prog)) ||
        !(await ensureDirPermission(listH))
      if (!stillNeeds) {
        toast.success('Mappa-engedély rendben — nem kell újra választani.')
        setNeedsPermission(false)
        setNeedsRepick(false)
      } else {
        toast.error(
          'Az engedély nem sikerült. Ha a böngésző elutasította, válaszd újra a mappákat.'
        )
      }
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : 'Az engedély kérése sikertelen.'
      )
      setNeedsRepick(true)
    } finally {
      setBusy(false)
    }
  }

  async function pickRole(role: 'program' | 'list') {
    // Fontos: a pickDirectory() ELŐTT ne legyen setState / re-render.
    // (setBusy, setProbeOk, false setFolderPicking → Chrome AbortError a választás után.)
    onPickingChange?.(true)
    let handle: FileSystemDirectoryHandle
    try {
      handle = await pickDirectory()
    } catch (e) {
      onPickingChange?.(false)
      if (e instanceof DOMException && e.name === 'AbortError') {
        toast.message('Mappa választás megszakítva.')
        return
      }
      toast.error(
        e instanceof Error ? e.message : 'A mappa választása sikertelen.'
      )
      return
    }
    onPickingChange?.(false)

    setProbeOk(null)
    setBusy(true)
    try {
      const granted = await ensureDirPermission(handle)
      if (!granted) {
        toast.error('Nincs írási engedély a mappához.')
        return
      }
      const adapter = directoryHandleToAdapter(handle)
      const names = await adapter.listFileNames()
      const warning = warnFolderChoice(
        handle.name,
        names,
        role === 'program' ? expect.program : expect.list
      )
      if (warning) toast.message(warning)

      const stored = await loadMachineFolders(machineId)
      let saved = false
      if (role === 'program') {
        setProgram({ name: handle.name, warning })
        pendingProgram.current = handle
        const other = stored?.list ?? pendingList.current
        if (other) {
          await persistPair(handle, other)
          saved = true
        }
      } else {
        setList({ name: handle.name, warning })
        pendingList.current = handle
        const other = stored?.program ?? pendingProgram.current
        if (other) {
          await persistPair(other, handle)
          saved = true
        }
      }

      toast.success(
        role === 'program'
          ? `Program mappa: ${handle.name}`
          : `Lista mappa: ${handle.name}`
      )
      if (saved) await refresh()
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : 'A mappa mentése sikertelen.'
      )
    } finally {
      setBusy(false)
    }
  }

  async function resolvePairHandles(): Promise<{
    program: FileSystemDirectoryHandle
    list: FileSystemDirectoryHandle
  } | null> {
    const stored = await loadMachineFolders(machineId)
    if (stored) return { program: stored.program, list: stored.list }
    if (pendingProgram.current && pendingList.current) {
      return {
        program: pendingProgram.current,
        list: pendingList.current
      }
    }
    if (storedProgram.current && storedList.current) {
      return {
        program: storedProgram.current,
        list: storedList.current
      }
    }
    return null
  }

  async function handleProbe() {
    setBusy(true)
    setProbeOk(null)
    try {
      const pair = await resolvePairHandles()
      if (!pair) {
        toast.error('Előbb válaszd ki mindkét mappát.')
        return
      }
      if (!(await ensureDirPermission(pair.program))) {
        toast.error('Program mappa engedélye hiányzik — kattints Engedélyezésre.')
        setNeedsPermission(true)
        return
      }
      if (!(await ensureDirPermission(pair.list))) {
        toast.error('Lista mappa engedélye hiányzik — kattints Engedélyezésre.')
        setNeedsPermission(true)
        return
      }
      await probeDirectory(directoryHandleToAdapter(pair.program))
      await probeDirectory(directoryHandleToAdapter(pair.list))
      await applyFromHandles(pair.program, pair.list)
      setProbeOk('Próbaírás sikerült mindkét mappában — OK ezen a gépen.')
      toast.success('Próbaírás sikerült.')
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : 'A próbaírás sikertelen.'
      )
    } finally {
      setBusy(false)
    }
  }

  async function handleClear() {
    setBusy(true)
    try {
      await clearMachineFolders(machineId)
      pendingProgram.current = null
      pendingList.current = null
      storedProgram.current = null
      storedList.current = null
      setProgram(null)
      setList(null)
      setPairSaved(false)
      setProbeOk(null)
      setNeedsPermission(false)
      setNeedsRepick(false)
      toast.success('Helyi mappák törölve ezen a számítógépen.')
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : 'A törlés sikertelen.'
      )
    } finally {
      setBusy(false)
    }
  }

  const incomplete =
    (program && !list) || (!program && list) || (program && list && !pairSaved)

  if (!supported) {
    return (
      <div className={shellClass}>
        <p className="text-label text-ink">Mappák ezen a számítógépen</p>
        <p className="text-hint text-ink-secondary">
          Chrome vagy Edge kell (HTTPS) a gépmappa-küldéshez. Addig ZIP
          letöltés marad.
        </p>
      </div>
    )
  }

  return (
    <div className={shellClass}>
      <p className="text-label text-ink">Mappák ezen a számítógépen</p>
      <p className="text-hint text-ink-secondary">
        Várt: {expect.program.folderName} + {expect.list.folderName}
        {' · '}
        csak ezen a gépen / böngészőprofilban. Újraindítás után egy
        Engedélyezés elég — nem kell újra választani.
      </p>

      {needsPermission ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/30 bg-warning-soft px-2 py-1.5">
          <p className="min-w-0 flex-1 text-hint text-warning-ink">
            A mappák megvannak, de az írási jog újraindítás után
            újra kell. Nem kell újra kiválasztani.
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled || busy}
            className="gap-1.5 shrink-0"
            onClick={() => void handleReauthorize()}
          >
            <ShieldCheck className="size-3.5" aria-hidden />
            Engedélyezés
          </Button>
        </div>
      ) : null}

      {needsRepick ? (
        <p className="text-hint text-danger-ink">
          A mentett mappa elérhetetlen vagy az engedély végleg elutasítva —
          válaszd újra a program és lista mappát.
        </p>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled || busy}
            className="gap-1.5"
            onClick={() => void pickRole('program')}
          >
            <FolderOpen className="size-3.5" aria-hidden />
            Program mappa
          </Button>
          {program ? (
            <span
              className="min-w-0 truncate text-hint text-ink"
              title={program.warning ?? program.name}
            >
              {program.name}
              {needsPermission ? (
                <span className="text-warning-ink"> · engedély kell</span>
              ) : program.warning ? (
                <span className="text-warning-ink"> · figyelmeztetés</span>
              ) : (
                <span className="text-ink-muted"> · ok</span>
              )}
            </span>
          ) : (
            <span className="text-hint text-ink-muted">nincs</span>
          )}
        </div>
        {program?.warning && !needsPermission ? (
          <p className="text-hint text-warning-ink">{program.warning}</p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={disabled || busy}
            className="gap-1.5"
            onClick={() => void pickRole('list')}
          >
            <FolderOpen className="size-3.5" aria-hidden />
            Lista mappa
          </Button>
          {list ? (
            <span
              className="min-w-0 truncate text-hint text-ink"
              title={list.warning ?? list.name}
            >
              {list.name}
              {needsPermission ? (
                <span className="text-warning-ink"> · engedély kell</span>
              ) : list.warning ? (
                <span className="text-warning-ink"> · figyelmeztetés</span>
              ) : (
                <span className="text-ink-muted"> · ok</span>
              )}
            </span>
          ) : (
            <span className="text-hint text-ink-muted">nincs</span>
          )}
        </div>
        {list?.warning && !needsPermission ? (
          <p className="text-hint text-warning-ink">{list.warning}</p>
        ) : null}
      </div>

      {incomplete ? (
        <p className="text-hint text-ink-secondary">
          {program && !list
            ? 'Válaszd a lista mappát is — mindkettő kell a mentéshez.'
            : !program && list
              ? 'Válaszd a program mappát is — mindkettő kell a mentéshez.'
              : null}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled || busy || !program || !list}
          onClick={() => void handleProbe()}
        >
          Próbaírás
        </Button>
        {program || list ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || busy}
            className="gap-1 text-ink-secondary"
            onClick={() => void handleClear()}
          >
            <Trash2 className="size-3.5" aria-hidden />
            Mappák törlése
          </Button>
        ) : null}
      </div>
      {probeOk ? (
        <p className="text-hint text-ink-secondary">{probeOk}</p>
      ) : null}
    </div>
  )
}
