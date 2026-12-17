'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/components/patterns/form-field'
import { PageHeaderWithNav as PageHeader } from '@/components/patterns/page-header-with-nav'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { elzartFigyelmeztetesSzoveg } from '@/lib/opti/csik-modositott'
import { upsertWorkshopSettingsAction } from '@/lib/workshop-settings/actions'
import {
  validateWorkshopSettings,
  WORKSHOP_RANGES,
  type WorkshopSettings
} from '@/lib/workshop-settings/types'

type Props = {
  initial: WorkshopSettings
  canWrite: boolean
}

function numField(raw: string, fallback: number): number {
  const n = Number(raw.replace(',', '.').trim())
  return Number.isFinite(n) ? n : fallback
}

export function WorkshopSettingsForm({ initial, canWrite }: Props) {
  const [value, setValue] = useState<WorkshopSettings>(initial)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [pending, startTransition] = useTransition()

  function patch(partial: Partial<WorkshopSettings>) {
    setValue((prev) => ({ ...prev, ...partial }))
  }

  function handleSave() {
    const errors = validateWorkshopSettings(value)
    setFieldErrors(errors)
    if (Object.keys(errors).length) {
      toast.error(Object.values(errors)[0])
      return
    }
    startTransition(async () => {
      const result = await upsertWorkshopSettingsAction(value)
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success('Műhelyszabályok mentve')
    })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Műhelyszabályok"
        description="Keskeny darabok a szabástérképen. Csak az új számolásra érvényes — kész tervet nem ír át."
      />

      {!canWrite ? (
        <p className="max-w-xl text-body text-ink-secondary">
          Csak tulajdonos vagy adminisztrátor módosíthatja.
        </p>
      ) : null}

      <div className="max-w-xl space-y-4">
        <div className="space-y-2 rounded-md border border-border px-3 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Switch
              id="ws-elzart"
              checked={value.elzartRahagyas}
              disabled={!canWrite || pending}
              label="Élzárt ráhagyás"
              title="Élzárt rövid oldalra min. szélesség"
              onCheckedChange={(checked) =>
                patch({ elzartRahagyas: checked })
              }
            />
            <FormField
              label="Min. (mm)"
              htmlFor="ws-min-elzart"
              error={fieldErrors.minElzart}
              className="w-28"
            >
              <Input
                id="ws-min-elzart"
                inputMode="numeric"
                disabled={!canWrite || pending || !value.elzartRahagyas}
                value={String(value.minElzart)}
                onChange={(e) =>
                  patch({
                    minElzart: numField(e.target.value, value.minElzart)
                  })
                }
              />
            </FormField>
          </div>
          <p className="text-hint text-ink-muted">
            Alap {WORKSHOP_RANGES.minElzart.min}–
            {WORKSHOP_RANGES.minElzart.max} mm (alap 130).
          </p>
          {!value.elzartRahagyas ? (
            <p className="text-[12px] text-danger-ink" role="status">
              {elzartFigyelmeztetesSzoveg(value.minElzart)}
            </p>
          ) : null}
        </div>

        <div className="space-y-2 rounded-md border border-border px-3 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Switch
              id="ws-nyers"
              checked={value.nyersRahagyas}
              disabled={!canWrite || pending}
              label="Nyers ráhagyás"
              title="Nem élzárt oldalra min. szélesség"
              onCheckedChange={(checked) =>
                patch({ nyersRahagyas: checked })
              }
            />
            <FormField
              label="Min. (mm)"
              htmlFor="ws-min-nyers"
              error={fieldErrors.minNyers}
              className="w-28"
            >
              <Input
                id="ws-min-nyers"
                inputMode="numeric"
                disabled={!canWrite || pending || !value.nyersRahagyas}
                value={String(value.minNyers)}
                onChange={(e) =>
                  patch({
                    minNyers: numField(e.target.value, value.minNyers)
                  })
                }
              />
            </FormField>
          </div>
          <p className="text-hint text-ink-muted">
            Alap {WORKSHOP_RANGES.minNyers.min}–
            {WORKSHOP_RANGES.minNyers.max} mm (alap 60).
          </p>
        </div>

        <div className="space-y-2 rounded-md border border-border px-3 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Switch
              id="ws-osszevonas"
              checked={value.osszevonas}
              disabled={!canWrite || pending}
              label="Összevonás"
              title="Keskeny darabok összevonása hasítással"
              onCheckedChange={(checked) => patch({ osszevonas: checked })}
            />
            <FormField
              label="Hasítás (mm)"
              htmlFor="ws-hasitas"
              error={fieldErrors.hasitas}
              className="w-28"
            >
              <Input
                id="ws-hasitas"
                inputMode="numeric"
                disabled={!canWrite || pending || !value.osszevonas}
                value={String(value.hasitas)}
                onChange={(e) =>
                  patch({ hasitas: numField(e.target.value, value.hasitas) })
                }
              />
            </FormField>
          </div>
          <p className="text-hint text-ink-muted">
            Alap {WORKSHOP_RANGES.hasitas.min}–{WORKSHOP_RANGES.hasitas.max}{' '}
            mm (alap 10).
          </p>
        </div>

        {canWrite ? (
          <div className="flex justify-end">
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={pending}
              onClick={handleSave}
            >
              {pending ? 'Mentés…' : 'Mentés'}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
