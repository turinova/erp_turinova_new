'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/components/patterns/form-field'
import { FormSection } from '@/components/patterns/form-section'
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
        description="A szabástérkép előtt a keskeny darabokat a műhely szabályai szerint készítjük elő (nagyobb méretre vágás, párosítás, visszavágás). A rendelés és az ár nem változik — csak a gyártási terv. Mentés után csak az új számolásokra érvényes; kész tervet nem ír át."
      />

      {!canWrite ? (
        <p className="max-w-xl text-body text-ink-secondary">
          Csak tulajdonos vagy adminisztrátor módosíthatja.
        </p>
      ) : null}

      <FormSection
        title="Keskeny darab"
        description="Ha egy oldal a megengedettnél keskenyebb, a program nagyobb mérettel tervez, majd a kezelő visszavágja vagy szétvágja. A rövid oldal élzárása dönti el, melyik minimum érvényes."
        columns={1}
        className="max-w-xl"
      >
        <div className="space-y-4">
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Switch
                id="ws-elzart"
                checked={value.elzartRahagyas}
                disabled={!canWrite || pending}
                label="Élzárt ráhagyás"
                title="Élzáró: legalább ennyi mm hosszú oldalt tud zárni"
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
            <p className="text-hint text-ink-secondary">
              Ha a darab rövid oldala élzárt, az élzáró legalább ennyi mm-es
              oldalt tud zárni. Ennél keskenyebb darabnál nagyobb méretre
              tervezünk, majd visszavágás / szétvágás következik. Tartomány:{' '}
              {WORKSHOP_RANGES.minElzart.min}–
              {WORKSHOP_RANGES.minElzart.max} mm (műhelyi alap: 130).
            </p>
            {!value.elzartRahagyas ? (
              <p className="text-[12px] text-danger-ink" role="status">
                {elzartFigyelmeztetesSzoveg(value.minElzart)}
              </p>
            ) : null}
          </div>

          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Switch
                id="ws-nyers"
                checked={value.nyersRahagyas}
                disabled={!canWrite || pending}
                label="Nyers ráhagyás"
                title="Nincs élzáró a rövid oldalon — kezelhető minimum"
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
            <p className="text-hint text-ink-secondary">
              Ha a rövid oldalon nincs élzáró, ettől keskenyebb darabot nem
              vágunk önmagában — legalább ennyi mm-re tervezünk (vagy
              összevonunk). Így a darab kezelhető a gépen és a műhelyben.
              Tartomány: {WORKSHOP_RANGES.minNyers.min}–
              {WORKSHOP_RANGES.minNyers.max} mm (műhelyi alap: 60).
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Switch
                id="ws-osszevonas"
                checked={value.osszevonas}
                disabled={!canWrite || pending}
                label="Összevonás"
                title="Két keskeny darab egyben, utólag hasítva"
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
                    patch({
                      hasitas: numField(e.target.value, value.hasitas)
                    })
                  }
                />
              </FormField>
            </div>
            <p className="text-hint text-ink-secondary">
              Ami a minimum alá esik, abból kettőt egyben vágunk; a kezelő
              utólag hasítja szét (jegyzet: „szétv 2db …”). A hasítás a két
              darab közötti fűrészszélesség mm-ben. Pár nélkül maradt darab
              nagyobb mérettel készül, majd visszavágás („visszav …”).
              Tartomány: {WORKSHOP_RANGES.hasitas.min}–
              {WORKSHOP_RANGES.hasitas.max} mm (műhelyi alap: 10). Kikapcsolva
              nincs párosítás — minden keskeny darab egyedül, ráhagyással.
            </p>
          </div>
        </div>
      </FormSection>

      {canWrite ? (
        <div className="flex max-w-xl justify-end">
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
  )
}
