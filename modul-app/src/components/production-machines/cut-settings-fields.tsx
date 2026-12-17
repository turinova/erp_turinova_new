'use client'

import { FormField } from '@/components/patterns/form-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MenuSelect } from '@/components/ui/menu-select'
import type { CutSettingsEditable } from '@/lib/opti/machine-profile'

const ALLAS_OPTIONS = [
  { value: 'vegyes', label: 'Vegyes' },
  { value: 'fekvo', label: 'Csak fekvő' }
]

type CutSettingsFieldsProps = {
  value: CutSettingsEditable
  onChange: (next: CutSettingsEditable) => void
  fieldErrors?: Record<string, string>
  showAdvanced: boolean
  onToggleAdvanced: () => void
}

function numField(raw: string, fallback: number): number {
  const n = Number(raw.replace(',', '.').trim())
  return Number.isFinite(n) ? n : fallback
}

export function CutSettingsFields({
  value,
  onChange,
  fieldErrors = {},
  showAdvanced,
  onToggleAdvanced
}: CutSettingsFieldsProps) {
  function patch(partial: Partial<CutSettingsEditable>) {
    onChange({ ...value, ...partial })
  }

  return (
    <div className="space-y-2 border-t border-border pt-2">
      <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
        Vágóprofil (savos)
      </p>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <FormField
          label="Fűrészlap (mm)"
          htmlFor="cut-kerf"
          error={fieldErrors.kerfMm}
        >
          <Input
            id="cut-kerf"
            inputMode="decimal"
            value={String(value.kerfMm)}
            onChange={(e) =>
              patch({ kerfMm: numField(e.target.value, value.kerfMm) })
            }
          />
        </FormField>
        <FormField
          label="Szélezés (mm)"
          htmlFor="cut-trim"
          error={fieldErrors.trimMm}
        >
          <Input
            id="cut-trim"
            inputMode="numeric"
            value={String(value.trimMm)}
            onChange={(e) =>
              patch({ trimMm: numField(e.target.value, value.trimMm) })
            }
          />
        </FormField>
        <FormField
          label="Legtöbb forgatás / tábla"
          htmlFor="cut-max-forgatas"
          error={fieldErrors.maxForgatas}
        >
          <Input
            id="cut-max-forgatas"
            inputMode="numeric"
            value={String(value.maxForgatas)}
            onChange={(e) =>
              patch({
                maxForgatas: numField(e.target.value, value.maxForgatas)
              })
            }
          />
        </FormField>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cut-allas">Táblaállás</Label>
          <MenuSelect
            id="cut-allas"
            value={value.allas}
            options={ALLAS_OPTIONS}
            allowEmpty={false}
            portal={false}
            onChange={(v) =>
              patch({ allas: v === 'fekvo' ? 'fekvo' : 'vegyes' })
            }
          />
          {fieldErrors.allas ? (
            <p className="text-hint text-destructive">{fieldErrors.allas}</p>
          ) : null}
        </div>

      </div>

      <button
        type="button"
        className="text-hint text-ink-secondary underline-offset-2 hover:underline"
        onClick={onToggleAdvanced}
      >
        {showAdvanced ? 'Haladó elrejtése' : 'Haladó'}
      </button>

      {showAdvanced ? (
        <div className="grid gap-2 rounded-md border border-border bg-subtle p-2 sm:grid-cols-3">
          <FormField
            label="Max. újravágás (mm)"
            htmlFor="cut-max-ujra"
            error={fieldErrors.maxUjraVagas}
          >
            <Input
              id="cut-max-ujra"
              inputMode="numeric"
              title="Leghosszabb vágás elfordított darabon"
              value={String(value.maxUjraVagas)}
              onChange={(e) =>
                patch({
                  maxUjraVagas: numField(e.target.value, value.maxUjraVagas)
                })
              }
            />
          </FormField>
          <FormField
            label="Max. sávmag álló (mm)"
            htmlFor="cut-max-sav"
            error={fieldErrors.maxSavMag}
          >
            <Input
              id="cut-max-sav"
              inputMode="numeric"
              title="Legmagasabb sáv álló táblán"
              value={String(value.maxSavMag)}
              onChange={(e) =>
                patch({
                  maxSavMag: numField(e.target.value, value.maxSavMag)
                })
              }
            />
          </FormField>
          <FormField
            label="Max. programsor"
            htmlFor="cut-max-sor"
            error={fieldErrors.maxProgramSor}
          >
            <Input
              id="cut-max-sor"
              inputMode="numeric"
              value={String(value.maxProgramSor)}
              onChange={(e) =>
                patch({
                  maxProgramSor: numField(
                    e.target.value,
                    value.maxProgramSor
                  )
                })
              }
            />
          </FormField>
          <FormField
            label="Eltehető maradék — rövid (mm)"
            htmlFor="cut-elteheto-rovid"
            error={fieldErrors.eltehetoRovidMm}
          >
            <Input
              id="cut-elteheto-rovid"
              inputMode="numeric"
              title="Legalább ennyi mm a rövidebb oldalon → eltehető, nem hulladék"
              value={String(value.eltehetoRovidMm)}
              onChange={(e) =>
                patch({
                  eltehetoRovidMm: numField(
                    e.target.value,
                    value.eltehetoRovidMm
                  )
                })
              }
            />
          </FormField>
          <FormField
            label="Eltehető maradék — hosszú (mm)"
            htmlFor="cut-elteheto-hosszu"
            error={fieldErrors.eltehetoHosszuMm}
          >
            <Input
              id="cut-elteheto-hosszu"
              inputMode="numeric"
              title="Legalább ennyi mm a hosszabb oldalon → eltehető, nem hulladék"
              value={String(value.eltehetoHosszuMm)}
              onChange={(e) =>
                patch({
                  eltehetoHosszuMm: numField(
                    e.target.value,
                    value.eltehetoHosszuMm
                  )
                })
              }
            />
          </FormField>
        </div>
      ) : null}
    </div>
  )
}
