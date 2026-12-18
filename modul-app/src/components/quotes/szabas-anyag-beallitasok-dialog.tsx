'use client'

import { useEffect, useMemo, useState } from 'react'

import { FormField } from '@/components/patterns/form-field'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MenuSelect } from '@/components/ui/menu-select'
import type { SavosPlanMaterialOverride } from '@/lib/opti/build-optimize-request'

type SzabasAnyagBeallitasokDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  materialName: string
  defaults: {
    trimMm: number
    lengthMm: number
    widthMm: number
  }
  value: SavosPlanMaterialOverride
  onApply: (next: SavosPlanMaterialOverride) => void
  onReset: () => void
}

type SzelezesMode = 'alap' | '10' | 'nincs' | 'egyedi'
type AllasMode = 'alap' | 'vegyes' | 'fekvo'
type SzalMode = 'alap' | 'kotott' | 'forgathato'
/** Alap = kulcs hiányzik (bekapcsolva). */
type SporolasMode = 'alap' | 'ki'

export function SzabasAnyagBeallitasokDialog({
  open,
  onOpenChange,
  materialName,
  defaults,
  value,
  onApply,
  onReset
}: SzabasAnyagBeallitasokDialogProps) {
  const initial = useMemo(() => {
    let szelezesMode: SzelezesMode = 'alap'
    let egyediSzelezes = defaults.trimMm
    if (value.szelezes === 0) szelezesMode = 'nincs'
    else if (value.szelezes === 10) szelezesMode = '10'
    else if (value.szelezes !== undefined) {
      szelezesMode = 'egyedi'
      egyediSzelezes = value.szelezes
    }

    const allasMode: AllasMode =
      value.allas === 'fekvo'
        ? 'fekvo'
        : value.allas === 'vegyes'
          ? 'vegyes'
          : 'alap'
    const szalMode: SzalMode =
      value.szalirany === 'kotott'
        ? 'kotott'
        : value.szalirany === 'forgathato'
          ? 'forgathato'
          : 'alap'
    const sporolasMode: SporolasMode =
      value.szelezesTablaert === false ? 'ki' : 'alap'

    return {
      szelezesMode,
      egyediSzelezes,
      boardH: value.boardHMm ?? defaults.lengthMm,
      boardW: value.boardWMm ?? defaults.widthMm,
      allasMode,
      szalMode,
      sporolasMode
    }
  }, [value, defaults, open])

  const [szelezesMode, setSzelezesMode] = useState<SzelezesMode>(
    initial.szelezesMode
  )
  const [egyediSzelezes, setEgyediSzelezes] = useState(initial.egyediSzelezes)
  const [boardH, setBoardH] = useState(initial.boardH)
  const [boardW, setBoardW] = useState(initial.boardW)
  const [allasMode, setAllasMode] = useState<AllasMode>(initial.allasMode)
  const [szalMode, setSzalMode] = useState<SzalMode>(initial.szalMode)
  const [sporolasMode, setSporolasMode] = useState<SporolasMode>(
    initial.sporolasMode
  )
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setSzelezesMode(initial.szelezesMode)
    setEgyediSzelezes(initial.egyediSzelezes)
    setBoardH(initial.boardH)
    setBoardW(initial.boardW)
    setAllasMode(initial.allasMode)
    setSzalMode(initial.szalMode)
    setSporolasMode(initial.sporolasMode)
    setError(null)
  }, [open, initial])

  function handleSave() {
    const next: SavosPlanMaterialOverride = {}

    if (szelezesMode === '10') next.szelezes = 10
    else if (szelezesMode === 'nincs') next.szelezes = 0
    else if (szelezesMode === 'egyedi') {
      if (egyediSzelezes < 5 || egyediSzelezes > 50) {
        setError('Egyedi szélezés: 5–50 mm.')
        return
      }
      next.szelezes = egyediSzelezes
    }

    if (
      boardH !== defaults.lengthMm ||
      boardW !== defaults.widthMm
    ) {
      if (!(boardH > 0 && boardW > 0)) {
        setError('Érvényes táblaméret kell.')
        return
      }
      next.boardHMm = boardH
      next.boardWMm = boardW
    }

    if (sporolasMode === 'ki') next.szelezesTablaert = false

    if (allasMode === 'vegyes') next.allas = 'vegyes'
    else if (allasMode === 'fekvo') next.allas = 'fekvo'

    if (szalMode === 'kotott') next.szalirany = 'kotott'
    else if (szalMode === 'forgathato') next.szalirany = 'forgathato'

    setError(null)
    onApply(next)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Beállítások — {materialName}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <div className="space-y-1.5">
            <Label>Szélezés</Label>
            <MenuSelect
              value={szelezesMode}
              options={[
                { value: 'alap', label: `Alap (${defaults.trimMm})` },
                { value: '10', label: '10 mm' },
                { value: 'nincs', label: 'Nincs' },
                { value: 'egyedi', label: 'Egyedi (5–50)' }
              ]}
              allowEmpty={false}
              portal={false}
              onChange={(v) => setSzelezesMode(v as SzelezesMode)}
            />
            {szelezesMode === 'egyedi' ? (
              <Input
                inputMode="numeric"
                value={String(egyediSzelezes)}
                onChange={(e) =>
                  setEgyediSzelezes(Number(e.target.value.replace(',', '.')) || 0)
                }
              />
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <FormField label="Tábla hossz (mm)" htmlFor="board-h">
              <Input
                id="board-h"
                inputMode="numeric"
                value={String(boardH)}
                onChange={(e) =>
                  setBoardH(Number(e.target.value.replace(',', '.')) || 0)
                }
              />
            </FormField>
            <FormField label="Tábla szélesség (mm)" htmlFor="board-w">
              <Input
                id="board-w"
                inputMode="numeric"
                value={String(boardW)}
                onChange={(e) =>
                  setBoardW(Number(e.target.value.replace(',', '.')) || 0)
                }
              />
            </FormField>
          </div>

          <div className="space-y-1.5">
            <Label>10 mm szélezés táblaspórolásért</Label>
            <MenuSelect
              value={sporolasMode}
              options={[
                { value: 'alap', label: 'Be (alap)' },
                { value: 'ki', label: 'Ki' }
              ]}
              allowEmpty={false}
              portal={false}
              onChange={(v) => setSporolasMode(v as SporolasMode)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Táblaállás</Label>
            <MenuSelect
              value={allasMode}
              options={[
                { value: 'alap', label: 'Alap' },
                { value: 'vegyes', label: 'Vegyes' },
                { value: 'fekvo', label: 'Csak fekvő' }
              ]}
              allowEmpty={false}
              portal={false}
              onChange={(v) => setAllasMode(v as AllasMode)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Szálirány</Label>
            <MenuSelect
              value={szalMode}
              options={[
                { value: 'alap', label: 'Alap' },
                { value: 'kotott', label: 'Kötött' },
                { value: 'forgathato', label: 'Forgatható' }
              ]}
              allowEmpty={false}
              portal={false}
              onChange={(v) => setSzalMode(v as SzalMode)}
            />
          </div>

          {error ? (
            <p className="text-hint text-destructive">{error}</p>
          ) : null}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onReset()
              onOpenChange(false)
            }}
          >
            Vissza az alapra
          </Button>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
            >
              Mégse
            </Button>
            <Button type="button" onClick={handleSave}>
              Alkalmaz
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
