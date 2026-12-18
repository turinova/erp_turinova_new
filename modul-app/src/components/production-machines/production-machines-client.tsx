'use client'

import { useMemo, useRef, useState, useTransition } from 'react'
import { Cog, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/patterns/confirm-dialog'
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow
} from '@/components/patterns/data-table'
import { FormField } from '@/components/patterns/form-field'
import { PageHeaderWithNav as PageHeader } from '@/components/patterns/page-header-with-nav'
import { StatusBadge } from '@/components/patterns/status-badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { MenuSelect } from '@/components/ui/menu-select'
import { CutSettingsFields } from '@/components/production-machines/cut-settings-fields'
import { MachineLocalFoldersPanel } from '@/components/production-machines/machine-local-folders-panel'
import {
  createProductionMachine,
  softDeleteProductionMachine,
  updateProductionMachine
} from '@/lib/production-machines/actions'
import type { ProductionMachineListItem } from '@/lib/production-machines/queries'
import type { MachineSlipInfo } from '@/lib/quotes/production-machine-slip'
import {
  defaultEditableSettings,
  editableFromProfile,
  parseCutController,
  resolveCutMachineProfile,
  type CutMachineKind,
  type CutSettingsEditable
} from '@/lib/opti/machine-profile'
import {
  EARLY_WORKDAYS,
  SLIP_HIT_DISARM,
  SLIP_LOOKBACK_WORKDAYS,
  SLIP_MIN_SAMPLE
} from '@/lib/quotes/production-machine-slip'
import type { ProductionMachineType } from '@/lib/supabase/database.types'

type ProductionMachinesClientProps = {
  initialRows: ProductionMachineListItem[]
  /** Gépenkénti ígéret-találat / csúszás (elmúlt 15 munkanap). */
  initialSlips?: MachineSlipInfo[]
  canWrite: boolean
}

type EditorState =
  | { mode: 'closed' }
  | { mode: 'create' }
  | { mode: 'edit'; row: ProductionMachineListItem }

const TYPE_OPTIONS = [
  { value: 'auto', label: 'Automata' },
  { value: 'manual', label: 'Kézi' }
]

const CONTROLLER_OPTIONS = [
  { value: '', label: 'Nincs (kézi)' },
  { value: 'sigma', label: 'Sigma' },
  { value: 'gabbiani', label: 'Gabbiani' }
]

export function ProductionMachinesClient({
  initialRows,
  initialSlips = [],
  canWrite
}: ProductionMachinesClientProps) {
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<EditorState>({ mode: 'closed' })
  const [deleteTarget, setDeleteTarget] =
    useState<ProductionMachineListItem | null>(null)
  const [name, setName] = useState('')
  const [comment, setComment] = useState('')
  const [usageLimitRaw, setUsageLimitRaw] = useState('100')
  const [machineType, setMachineType] = useState<ProductionMachineType>('auto')
  const [priorityRaw, setPriorityRaw] = useState('100')
  const [maxJobFmRaw, setMaxJobFmRaw] = useState('30')
  const [active, setActive] = useState(true)
  const [cutController, setCutController] = useState<CutMachineKind | null>(
    null
  )
  const [cutSettings, setCutSettings] = useState<CutSettingsEditable | null>(
    null
  )
  const [showCutAdvanced, setShowCutAdvanced] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [pending, startTransition] = useTransition()
  /**
   * Finder nyitva — ref, NEM state (setState a picker előtt AbortError-t okoz Chrome-ban).
   */
  const folderPickingRef = useRef(false)

  const slipById = useMemo(() => {
    const map = new Map<string, MachineSlipInfo>()
    for (const s of initialSlips) map.set(s.machineId, s)
    return map
  }, [initialSlips])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return initialRows
    return initialRows.filter((row) => {
      return (
        row.name.toLowerCase().includes(term) ||
        (row.comment ?? '').toLowerCase().includes(term) ||
        String(row.usage_limit_per_day).includes(term) ||
        row.machine_type.includes(term)
      )
    })
  }, [initialRows, search])

  function openCreate() {
    setName('')
    setComment('')
    setUsageLimitRaw('100')
    setMachineType('auto')
    setPriorityRaw('100')
    setMaxJobFmRaw('30')
    setActive(true)
    setCutController(null)
    setCutSettings(null)
    setShowCutAdvanced(false)
    setFieldErrors({})
    setEditor({ mode: 'create' })
  }

  function openEdit(row: ProductionMachineListItem) {
    setName(row.name)
    setComment(row.comment ?? '')
    setUsageLimitRaw(String(row.usage_limit_per_day))
    setMachineType(row.machine_type)
    setPriorityRaw(String(row.priority))
    setMaxJobFmRaw(row.max_job_fm != null ? String(row.max_job_fm) : '30')
    setActive(row.active)
    const kind = parseCutController(row.cut_controller)
    setCutController(kind)
    if (kind) {
      const profile = resolveCutMachineProfile(
        { id: row.id, name: row.name, cut_controller: kind },
        row.cut_settings
      )
      setCutSettings(
        profile
          ? editableFromProfile(profile)
          : defaultEditableSettings(kind)
      )
    } else {
      setCutSettings(null)
    }
    setShowCutAdvanced(false)
    setFieldErrors({})
    setEditor({ mode: 'edit', row })
  }

  function closeEditor() {
    if (pending) return
    setEditor({ mode: 'closed' })
    setFieldErrors({})
  }

  function handleSave() {
    startTransition(async () => {
      const payload = {
        name,
        comment,
        usageLimitPerDayRaw: usageLimitRaw,
        machineType,
        priorityRaw,
        maxJobFmRaw,
        active,
        cutController,
        cutSettings: cutController
          ? (cutSettings ?? defaultEditableSettings(cutController))
          : null
      }
      const result =
        editor.mode === 'edit'
          ? await updateProductionMachine({ id: editor.row.id, ...payload })
          : await createProductionMachine(payload)

      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {})
        toast.error(result.message)
        return
      }

      toast.success(
        editor.mode === 'edit' ? 'Gyártógép mentve.' : 'Gyártógép létrehozva.'
      )
      setEditor({ mode: 'closed' })
      setFieldErrors({})
    })
  }

  function handleDelete() {
    if (!deleteTarget) return
    startTransition(async () => {
      const result = await softDeleteProductionMachine(deleteTarget.id)
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success(`„${deleteTarget.name}” törölve.`)
      setDeleteTarget(null)
    })
  }

  const editorOpen = editor.mode !== 'closed'

  return (
    <div>
      <PageHeader
        title="Gyártógépek"
        description="Műhelygépek a gyártásba adáshoz. A Találat / Csúszás az elmúlt 15 munkanap ígéret-tartása — ez vezérli a javaslat korrekcióját."
        actions={
          canWrite ? (
            <Button type="button" onClick={openCreate}>
              <Plus className="size-3.5" aria-hidden />
              Új gyártógép
            </Button>
          ) : null
        }
      />

      <p className="mb-3 max-w-2xl text-hint text-ink-secondary">
        Automata: ha a találat &lt; 75% → +1 nap, &lt; 60% → +2 nap csúszás (legalább{' '}
        {SLIP_MIN_SAMPLE} lejárt ígéret); visszaállás csak {Math.round(SLIP_HIT_DISARM * 100)}%
        felett. Ha a szabásnap 2+ munkanappal későbbi, +1 nap. Kézi gépnél mindig 0. Ablak:{' '}
        {SLIP_LOOKBACK_WORKDAYS} munkanap. Korán = legalább {EARLY_WORKDAYS} nappal az ígéret
        előtt kész — ha magas, túl óvatos az ígéret.
      </p>

      <div className="mb-3">
        <label className="sr-only" htmlFor="production-machine-search">
          Keresés
        </label>
        <div className="relative max-w-sm">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted"
            aria-hidden
          />
          <Input
            id="production-machine-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Keresés név szerint…"
            className="pl-8"
          />
        </div>
      </div>

      {initialRows.length === 0 ? (
        <EmptyProductionMachines canWrite={canWrite} onCreate={openCreate} />
      ) : filtered.length === 0 ? (
        <p className="rounded-md border border-dashed border-border bg-subtle p-4 text-body text-ink-secondary">
          Nincs találat a „{search}” keresésre.
        </p>
      ) : (
        <DataTable>
          <DataTableHead>
            <DataTableRow>
              <DataTableHeaderCell>Név</DataTableHeaderCell>
              <DataTableHeaderCell>Típus</DataTableHeaderCell>
              <DataTableHeaderCell className="text-right">
                Prio
              </DataTableHeaderCell>
              <DataTableHeaderCell className="text-right">
                Napi limit
              </DataTableHeaderCell>
              <DataTableHeaderCell className="text-right">
                Max job
              </DataTableHeaderCell>
              <DataTableHeaderCell className="text-right">
                Találat
              </DataTableHeaderCell>
              <DataTableHeaderCell className="text-right">
                Korán
              </DataTableHeaderCell>
              <DataTableHeaderCell className="text-right">
                Csúszás
              </DataTableHeaderCell>
              <DataTableHeaderCell>Állapot</DataTableHeaderCell>
              <DataTableHeaderCell className="w-[1%] whitespace-nowrap text-right">
                Műveletek
              </DataTableHeaderCell>
            </DataTableRow>
          </DataTableHead>
          <DataTableBody>
            {filtered.map((row) => {
              const slip = slipById.get(row.id)
              return (
              <DataTableRow key={row.id}>
                <DataTableCell>
                  <span className="font-medium">{row.name}</span>
                  {row.comment ? (
                    <span className="mt-0.5 block truncate text-hint text-ink-secondary">
                      {row.comment}
                    </span>
                  ) : null}
                </DataTableCell>
                <DataTableCell className="text-ink-secondary">
                  {row.machine_type === 'manual' ? 'Kézi' : 'Automata'}
                </DataTableCell>
                <DataTableCell className="text-right tabular-nums">
                  {row.priority}
                </DataTableCell>
                <DataTableCell className="text-right tabular-nums">
                  {row.usage_limit_per_day} fm
                </DataTableCell>
                <DataTableCell className="text-right tabular-nums text-ink-secondary">
                  {row.machine_type === 'manual' && row.max_job_fm != null
                    ? `${row.max_job_fm} fm`
                    : '—'}
                </DataTableCell>
                <DataTableCell className="text-right tabular-nums">
                  <HitCell slip={slip} machineType={row.machine_type} />
                </DataTableCell>
                <DataTableCell className="text-right tabular-nums">
                  <EarlyCell slip={slip} machineType={row.machine_type} />
                </DataTableCell>
                <DataTableCell className="text-right">
                  <SlipCell slip={slip} machineType={row.machine_type} />
                </DataTableCell>
                <DataTableCell>
                  <StatusBadge tone={row.active ? 'success' : 'neutral'}>
                    {row.active ? 'Aktív' : 'Inaktív'}
                  </StatusBadge>
                </DataTableCell>
                <DataTableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    {canWrite ? (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(row)}
                        >
                          Szerkesztés
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-danger-ink hover:text-danger-ink"
                          onClick={() => setDeleteTarget(row)}
                        >
                          Törlés
                        </Button>
                      </>
                    ) : (
                      <span className="text-hint text-ink-secondary">
                        Csak olvasás
                      </span>
                    )}
                  </div>
                </DataTableCell>
              </DataTableRow>
              )
            })}
          </DataTableBody>
        </DataTable>
      )}

      {editorOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/50"
          aria-hidden
        />
      ) : null}
      <Dialog
        // modal=false: nincs focus-trap / body pointer-events:none —
        // különben a showDirectoryPicker választás után AbortError (Chrome).
        modal={false}
        open={editorOpen}
        onOpenChange={(open) => {
          if (!open && folderPickingRef.current) return
          if (!open) closeEditor()
        }}
      >
        <DialogContent
          className="flex max-h-[min(90dvh,880px)] w-[calc(100vw-1.5rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0"
          // Bezárás: Mégse / X. Outside dismiss tilos (mappa-választó).
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          onFocusOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => {
            if (folderPickingRef.current) e.preventDefault()
          }}
        >
          <DialogHeader className="shrink-0 border-b border-border px-4 py-3 pr-10">
            <DialogTitle>
              {editor.mode === 'edit'
                ? 'Gyártógép szerkesztése'
                : 'Új gyártógép'}
            </DialogTitle>
            <DialogDescription>
              A típus és a napi limit a gyártásba adás javaslatát vezérli.
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {/*
              <lg: 1 oszlop (scroll). lg+: 3 oszlop —
              ki/mennyi | hogyan vág | hova küld.
            */}
            <div
              className={
                cutController
                  ? 'grid gap-4 lg:grid-cols-3 lg:gap-0'
                  : 'grid gap-4'
              }
            >
              {/* 1 — azonosító / kapacitás */}
              <section
                className={
                  cutController
                    ? 'space-y-2 lg:border-r lg:border-border lg:pr-4'
                    : 'space-y-2'
                }
                aria-label="Azonosító és kapacitás"
              >
                <p className="text-label text-ink">Azonosító</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <FormField
                    label="Név"
                    htmlFor="production-machine-name"
                    required
                    error={fieldErrors.name}
                    className="sm:col-span-2"
                  >
                    <Input
                      id="production-machine-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={100}
                      autoFocus
                      disabled={pending}
                    />
                  </FormField>

                  <FormField
                    label="Típus"
                    htmlFor="production-machine-type"
                    required
                  >
                    <MenuSelect
                      id="production-machine-type"
                      value={machineType}
                      disabled={pending}
                      allowEmpty={false}
                      portal={false}
                      options={TYPE_OPTIONS}
                      onChange={(v) =>
                        setMachineType(v === 'manual' ? 'manual' : 'auto')
                      }
                    />
                  </FormField>

                  <FormField
                    label="Prioritás"
                    htmlFor="production-machine-priority"
                    required
                    error={fieldErrors.priority}
                  >
                    <Input
                      id="production-machine-priority"
                      inputMode="numeric"
                      title="Kisebb szám = előbb kap munkát"
                      value={priorityRaw}
                      onChange={(e) => setPriorityRaw(e.target.value)}
                      disabled={pending}
                    />
                  </FormField>

                  <FormField
                    label="Napi kapacitás (fm)"
                    htmlFor="production-machine-limit"
                    required
                    error={fieldErrors.usageLimitPerDay}
                  >
                    <Input
                      id="production-machine-limit"
                      inputMode="numeric"
                      title="Tervezési plafon a javaslóhoz"
                      value={usageLimitRaw}
                      onChange={(e) => setUsageLimitRaw(e.target.value)}
                      disabled={pending}
                    />
                  </FormField>

                  {machineType === 'manual' ? (
                    <FormField
                      label="Max. job fm"
                      htmlFor="production-machine-max-job"
                      required
                      error={fieldErrors.maxJobFm}
                    >
                      <Input
                        id="production-machine-max-job"
                        inputMode="decimal"
                        title="Ennél hosszabb szabás nem kerül kézi gépre"
                        value={maxJobFmRaw}
                        onChange={(e) => setMaxJobFmRaw(e.target.value)}
                        disabled={pending}
                      />
                    </FormField>
                  ) : null}

                  <FormField
                    label="Megjegyzés"
                    htmlFor="production-machine-comment"
                    optionalLabel
                    className={
                      machineType === 'manual' ? 'sm:col-span-2' : undefined
                    }
                  >
                    <Input
                      id="production-machine-comment"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      disabled={pending}
                    />
                  </FormField>
                </div>

                <label className="flex items-center gap-2 text-body text-ink">
                  <input
                    type="checkbox"
                    className="size-3.5 rounded border-border"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    disabled={pending}
                  />
                  Aktív (választható gyártásbaadáskor)
                </label>
              </section>

              {/* 2 — vezérlés + vágóprofil */}
              {cutController ? (
                <section
                  className="space-y-2 border-t border-border pt-3 lg:border-r lg:border-t-0 lg:px-4 lg:pt-0"
                  aria-label="Vágóprofil"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="production-machine-controller"
                      className="text-label text-ink"
                    >
                      Vezérlés
                    </label>
                    <MenuSelect
                      id="production-machine-controller"
                      value={cutController}
                      disabled={pending}
                      allowEmpty={false}
                      portal={false}
                      options={CONTROLLER_OPTIONS}
                      onChange={(v) => {
                        const next = parseCutController(v || null)
                        setCutController(next)
                        if (next) {
                          setCutSettings((prev) =>
                            prev ?? defaultEditableSettings(next)
                          )
                        } else {
                          setCutSettings(null)
                          setShowCutAdvanced(false)
                        }
                      }}
                    />
                  </div>
                  <CutSettingsFields
                    value={
                      cutSettings ?? defaultEditableSettings(cutController)
                    }
                    onChange={(next) => setCutSettings(next)}
                    fieldErrors={fieldErrors}
                    showAdvanced={showCutAdvanced}
                    onToggleAdvanced={() => setShowCutAdvanced((v) => !v)}
                    fieldGridClassName="grid gap-2 sm:grid-cols-2"
                    bare
                  />
                </section>
              ) : (
                <section className="space-y-1.5" aria-label="Vezérlés">
                  <label
                    htmlFor="production-machine-controller"
                    className="text-label text-ink"
                  >
                    Vezérlés
                  </label>
                  <MenuSelect
                    id="production-machine-controller"
                    value=""
                    disabled={pending}
                    allowEmpty={false}
                    portal={false}
                    options={CONTROLLER_OPTIONS}
                    onChange={(v) => {
                      const next = parseCutController(v || null)
                      setCutController(next)
                      if (next) {
                        setCutSettings((prev) =>
                          prev ?? defaultEditableSettings(next)
                        )
                      } else {
                        setCutSettings(null)
                        setShowCutAdvanced(false)
                      }
                    }}
                  />
                </section>
              )}

              {/* 3 — helyi mappák (csak Sigma/Gabbiani szerkesztéskor) */}
              {cutController ? (
                <section
                  className="border-t border-border pt-3 lg:border-t-0 lg:pl-4 lg:pt-0"
                  aria-label="Helyi mappák"
                >
                  {editor.mode === 'edit' ? (
                    <MachineLocalFoldersPanel
                      machineId={editor.row.id}
                      kind={cutController}
                      disabled={pending}
                      bare
                      onPickingChange={(picking) => {
                        folderPickingRef.current = picking
                      }}
                    />
                  ) : (
                    <div className="space-y-1.5">
                      <p className="text-label text-ink">
                        Mappák ezen a számítógépen
                      </p>
                      <p className="text-hint text-ink-secondary">
                        Mentés után, szerkesztéskor állíthatod be.
                      </p>
                    </div>
                  )}
                </section>
              ) : null}
            </div>
          </div>

          <DialogFooter className="shrink-0 border-t border-border px-4 py-3">
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={closeEditor}
            >
              Mégse
            </Button>
            <Button
              type="button"
              disabled={pending}
              loading={pending}
              onClick={handleSave}
            >
              {editor.mode === 'edit' ? 'Mentés' : 'Létrehozás'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !pending) setDeleteTarget(null)
        }}
        title="Gyártógép törlése"
        description={
          deleteTarget
            ? `Biztosan törlöd a(z) „${deleteTarget.name}” gyártógépet?`
            : ''
        }
        confirmLabel="Törlés"
        loading={pending}
        onConfirm={handleDelete}
      />
    </div>
  )
}

function HitCell({
  slip,
  machineType
}: {
  slip: MachineSlipInfo | undefined
  machineType: ProductionMachineType
}) {
  if (machineType === 'manual') {
    return <span className="text-ink-secondary">—</span>
  }
  if (!slip || slip.sampleN === 0) {
    return (
      <span className="text-ink-secondary" title="Még nincs lejárt ígéret a mintában">
        —
      </span>
    )
  }
  const pct = Math.round((slip.hits / slip.sampleN) * 100)
  const low = slip.sampleN < SLIP_MIN_SAMPLE
  const warn = !low && pct < 75
  return (
    <span
      className={
        warn ? 'font-medium text-danger-ink' : 'text-ink'
      }
      title={
        low
          ? `Kevés minta (n=${slip.sampleN}, kell ≥${SLIP_MIN_SAMPLE}) — csúszás 0`
          : `${slip.hits} / ${slip.sampleN} ígéret tartva`
      }
    >
      {pct}%
      <span className="ml-1 text-hint text-ink-secondary">
        (n={slip.sampleN})
      </span>
    </span>
  )
}

/** Korán ≥ 25% → túl óvatos ígéret (backteszt cél: &lt; 25%). */
function EarlyCell({
  slip,
  machineType
}: {
  slip: MachineSlipInfo | undefined
  machineType: ProductionMachineType
}) {
  if (machineType === 'manual' || !slip || slip.readyN === 0) {
    return <span className="text-ink-secondary">—</span>
  }
  const pct = Math.round((slip.earlyN / slip.readyN) * 100)
  const dev = slip.meanDeviationWorkdays ?? 0
  const devLabel = `${dev > 0 ? '+' : ''}${dev.toLocaleString('hu-HU')} nap`
  return (
    <span
      className={pct >= 25 ? 'font-medium text-warning-ink' : 'text-ink'}
      title={`${slip.earlyN} / ${slip.readyN} kész munka legalább ${EARLY_WORKDAYS} nappal korábban. Átlagos eltérés: ${devLabel}`}
    >
      {pct}%
      <span className="ml-1 text-hint text-ink-secondary">({devLabel})</span>
    </span>
  )
}

function SlipCell({
  slip,
  machineType
}: {
  slip: MachineSlipInfo | undefined
  machineType: ProductionMachineType
}) {
  if (machineType === 'manual') {
    return <span className="text-ink-secondary">0</span>
  }
  const days = slip?.slipWorkdays ?? 0
  if (days <= 0) {
    return <span className="text-ink-secondary">0</span>
  }
  return (
    <StatusBadge tone="warning">+{days} nap</StatusBadge>
  )
}

function EmptyProductionMachines({
  canWrite,
  onCreate
}: {
  canWrite: boolean
  onCreate: () => void
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-border bg-subtle px-4 py-10 text-center">
      <Cog className="size-8 text-ink-secondary" aria-hidden />
      <div className="space-y-1">
        <p className="text-body font-medium text-ink">Még nincs gyártógép</p>
        <p className="max-w-sm text-body text-ink-secondary">
          Add hozzá a műhelygépeket, mielőtt megrendelést gyártásba adsz.
        </p>
      </div>
      {canWrite ? (
        <Button type="button" onClick={onCreate}>
          <Plus className="size-3.5" aria-hidden />
          Új gyártógép
        </Button>
      ) : null}
    </div>
  )
}
