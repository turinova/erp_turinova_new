'use client'

import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  elhelyez,
  eltehetoE,
  hatsoSzelE,
  tablaBeallitas,
  type Beallitas,
  type Tabla
} from '@/lib/opti/engine/szabasterkep'
import { vagasiSor, type Szint, type Vagas } from '@/lib/opti/engine/vagasok'
import {
  ELTEHETO_ALAP,
  type EltehetoMin
} from '@/lib/quotes/szabas-terkep-design'
import { cn } from '@/lib/utils'

export type VagasiNezet = 'terv' | 'vagasok' | 'lepesek'
type Props = {
  tabla: Tabla
  beallitas: Beallitas
  /** darab id → a rendelés szerinti méret */
  adat: Record<string, { hossz: number; szel: number }>
  /** "hossz × szél" → háttérszín (meretSzinek) */
  szinek: Record<string, string>
  /** Eltehető maradék küszöb (gépprofil). */
  eltehetoMin?: EltehetoMin
  kezdoNezet?: VagasiNezet
  /** Ha true, a külső Terv nézetet használják — itt nincs Terv tab. */
  hideTervTab?: boolean
  className?: string
}

const SZINTEK: Record<Szint, { nev: string; szin: string }> = {
  1: { nev: 'Sáv', szin: '#1D4ED8' },
  2: { nev: 'Szelet', szin: '#C2410C' },
  3: { nev: 'Sor', szin: '#15803D' },
  4: { nev: 'Darab', szin: '#7E22CE' }
}
const LEPES_MS = 1100

export function VagasiTerkep({
  tabla,
  beallitas,
  adat,
  szinek,
  eltehetoMin = ELTEHETO_ALAP,
  kezdoNezet = 'vagasok',
  hideTervTab = false,
  className
}: Props) {
  const [nezet, setNezet] = useState<VagasiNezet>(
    hideTervTab && kezdoNezet === 'terv' ? 'vagasok' : kezdoNezet
  )
  const [lepes, setLepes] = useState(1)
  const [megy, setMegy] = useState(false)
  // Rajzoláshoz standing/fekvő méretek; elhelyez/vagasiSor az anyag beallitasát kapja.
  const b = tablaBeallitas(tabla, beallitas)
  const rajz = useMemo(() => elhelyez(tabla, beallitas), [tabla, beallitas])
  const sor = useMemo(() => vagasiSor(tabla, beallitas), [tabla, beallitas])
  const osszes = sor.vagasok.length
  const aktualis = Math.min(lepes, Math.max(1, osszes))
  const most: Vagas | undefined =
    nezet === 'lepesek' && osszes > 0 ? sor.vagasok[aktualis - 1] : undefined

  useEffect(() => {
    setLepes(1)
    setMegy(false)
  }, [tabla])

  useEffect(() => {
    if (kezdoNezet === 'terv' && hideTervTab) return
    setNezet(kezdoNezet)
    setMegy(false)
  }, [kezdoNezet, hideTervTab])

  useEffect(() => {
    if (!megy || nezet !== 'lepesek') return
    if (lepes >= osszes) {
      setMegy(false)
      return
    }
    const t = setTimeout(() => setLepes((n) => n + 1), LEPES_MS)
    return () => clearTimeout(t)
  }, [megy, lepes, osszes, nezet])

  const ugras = (n: number) => {
    setMegy(false)
    setLepes(Math.max(1, Math.min(osszes, n)))
  }
  const lejatszas = () => {
    if (!megy && aktualis >= osszes) setLepes(1)
    setMegy(!megy)
  }
  const billentyu = (e: KeyboardEvent) => {
    if (
      nezet !== 'lepesek' ||
      (e.target as HTMLElement).closest('button, [role=slider], [role=radio]')
    )
      return
    if (e.key === 'ArrowRight') ugras(aktualis + 1)
    else if (e.key === 'ArrowLeft') ugras(aktualis - 1)
    else if (e.key === ' ') lejatszas()
    else return
    e.preventDefault()
  }

  const lathato =
    nezet === 'terv'
      ? []
      : nezet === 'vagasok'
        ? sor.vagasok
        : sor.vagasok.slice(0, Math.max(0, aktualis - 1))
  const vanSzint = ([1, 2, 3, 4] as const).filter((s) =>
    sor.vagasok.some((v) => v.szint === s)
  )

  return (
    <section
      className={cn(
        'flex h-full min-h-0 flex-col gap-3 outline-none',
        className
      )}
      tabIndex={0}
      onKeyDown={billentyu}
      aria-label="Vágási térkép"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        {!hideTervTab ? (
          <ToggleGroup
            type="single"
            variant="outline"
            value={nezet}
            onValueChange={(v: string) => {
              if (!v) return
              setNezet(v as VagasiNezet)
              setMegy(false)
            }}
            aria-label="Nézet"
          >
            <ToggleGroupItem value="terv" className="px-4">
              Terv
            </ToggleGroupItem>
            <ToggleGroupItem value="vagasok" className="px-4">
              Vágások
            </ToggleGroupItem>
            <ToggleGroupItem value="lepesek" className="px-4">
              Lépésenként
            </ToggleGroupItem>
          </ToggleGroup>
        ) : (
          <div />
        )}
        {nezet !== 'terv' && (
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px]">
            {vanSzint.map((s) => (
              <li key={s} className="flex items-center gap-2">
                <span
                  className="h-1 w-6 rounded-full"
                  style={{ background: SZINTEK[s].szin }}
                  aria-hidden
                />
                {s}. {SZINTEK[s].nev}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="min-h-0 flex-1">
        <svg
          viewBox={`-12 -12 ${b.hossz + 24} ${b.szel + 24}`}
          className="h-full w-full select-none"
          role="img"
          aria-label={most ? most.felirat : 'Szabástérkép'}
        >
          <rect width={b.hossz} height={b.szel} fill="#515B61" />
          {rajz.maradek
            .filter((m) => !hatsoSzelE(m, b))
            .map((m, i) => {
              const jo = eltehetoE(m, eltehetoMin)
              return (
                <g key={i}>
                  <rect
                    x={m.x}
                    y={b.szel - m.y - m.mag}
                    width={m.szel}
                    height={m.mag}
                    fill={jo ? '#CDEBDB' : '#D3D9D9'}
                    stroke={jo ? '#9BC4B0' : '#B8BEC0'}
                    strokeWidth={1}
                  />
                  <Felirat
                    {...m}
                    b={b}
                    szoveg={`${Math.floor(Math.max(m.szel, m.mag))} × ${Math.floor(Math.min(m.szel, m.mag))}`}
                    szin={jo ? '#0A5A3C' : '#4A5156'}
                    max={34}
                  />
                </g>
              )
            })}
          {rajz.darabok.map((d) => {
            const a = adat[d.id]
            const meret = `${a?.hossz ?? d.szel} × ${a?.szel ?? d.mag}`
            const kesz = nezet !== 'lepesek' || (sor.kesz[d.id] ?? 0) <= aktualis
            return (
              <g key={d.id}>
                <rect
                  x={d.x}
                  y={b.szel - d.y - d.mag}
                  width={d.szel}
                  height={d.mag}
                  fill={kesz ? (szinek[meret] ?? '#FFFFFF') : '#EEF1F2'}
                />
                <Felirat
                  {...d}
                  b={b}
                  szoveg={meret}
                  szin={kesz ? '#1B1F22' : '#7A8388'}
                  max={44}
                />
              </g>
            )
          })}

          {most && <Kiemeles m={most.munkadarab} b={b} />}
          {lathato.map((v) => (
            <Vonal key={v.sorszam} v={v} b={b} halvany={nezet === 'lepesek'} />
          ))}
          {most && (
            <Vonal key={`most-${most.sorszam}`} v={most} b={b} animalt />
          )}
        </svg>
      </div>

      <div className="min-h-[5.5rem]">
        {nezet === 'vagasok' && (
          <p className="text-[13px] tabular-nums text-ink">
            {osszes} vágás, {rajz.vagasM.toFixed(1).replace('.', ',')} m.{' '}
            {sor.ujraBeadas > 0
              ? `${sor.ujraBeadas} darabot kell elfordítva újra beadni.`
              : 'Nincs újra beadandó darab.'}
          </p>
        )}

        {nezet === 'lepesek' && most && (
          <div className="flex flex-col gap-3">
            <p
              className="flex flex-wrap items-baseline gap-x-3 text-[14px]"
              aria-live="polite"
            >
              <strong
                className="font-semibold"
                style={{ color: SZINTEK[most.szint].szin }}
              >
                {most.szint}. {SZINTEK[most.szint].nev}
              </strong>
              <span>{most.felirat}</span>
              {most.szint > 2 && (
                <span className="text-ink-muted">Elfordítva, újra beadva</span>
              )}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                className="size-8 shrink-0 px-0"
                onClick={() => ugras(1)}
                disabled={aktualis === 1}
                aria-label="Elölről"
              >
                <RotateCcw className="size-3.5" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="size-8 shrink-0 px-0"
                onClick={() => ugras(aktualis - 1)}
                disabled={aktualis === 1}
                aria-label="Előző vágás"
              >
                <ChevronLeft className="size-3.5" />
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="size-8 shrink-0 px-0"
                onClick={lejatszas}
                aria-label={megy ? 'Szünet' : 'Lejátszás'}
              >
                {megy ? (
                  <Pause className="size-3.5" />
                ) : (
                  <Play className="size-3.5" />
                )}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="size-8 shrink-0 px-0"
                onClick={() => ugras(aktualis + 1)}
                disabled={aktualis === osszes}
                aria-label="Következő vágás"
              >
                <ChevronRight className="size-3.5" />
              </Button>
              <Slider
                className="flex-1"
                min={1}
                max={Math.max(1, osszes)}
                step={1}
                value={[aktualis]}
                onValueChange={([n]) => ugras(n)}
                aria-label="Vágás sorszáma"
              />
              <span className="w-16 text-right text-[13px] tabular-nums">
                {aktualis} / {osszes}
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

function Vonal({
  v,
  b,
  halvany,
  animalt
}: {
  v: Vagas
  b: Beallitas
  halvany?: boolean
  animalt?: boolean
}) {
  const p = {
    x1: v.x1,
    x2: v.x2,
    y1: b.szel - v.y1,
    y2: b.szel - v.y2
  }
  return (
    <g strokeLinecap="butt">
      {animalt && <line {...p} stroke="#FFFFFF" strokeWidth={26} />}
      <line
        {...p}
        stroke={SZINTEK[v.szint].szin}
        strokeWidth={animalt ? 16 : 9}
        opacity={halvany ? 0.45 : 1}
        pathLength={1}
        className={animalt ? 'vagas-fut' : undefined}
      />
    </g>
  )
}

/** A munkadarabon kívül minden elhalványul, így látszik, meddig ér a vágás. */
function Kiemeles({ m, b }: { m: Vagas['munkadarab']; b: Beallitas }) {
  const y = b.szel - m.y - m.mag
  return (
    <g pointerEvents="none">
      <path
        fillRule="evenodd"
        fill="#FFFFFF"
        opacity={0.68}
        d={`M0 0H${b.hossz}V${b.szel}H0Z M${m.x} ${y}H${m.x + m.szel}V${y + m.mag}H${m.x}Z`}
      />
      <rect
        x={m.x}
        y={y}
        width={m.szel}
        height={m.mag}
        fill="none"
        stroke="#1B1F22"
        strokeWidth={7}
      />
    </g>
  )
}

function Felirat({
  x,
  y,
  szel,
  mag,
  b,
  szoveg,
  szin,
  max
}: {
  x: number
  y: number
  szel: number
  mag: number
  b: Beallitas
  szoveg: string
  szin: string
  max: number
}) {
  const allo = szel < mag && szel < 260
  const [w, h] = allo ? [mag, szel] : [szel, mag]
  const meret = Math.min(max, (w - 24) / (szoveg.length * 0.56), h - 16)
  if (meret < 16) return null
  return (
    <text
      transform={`translate(${x + szel / 2} ${b.szel - y - mag / 2})${allo ? ' rotate(-90)' : ''}`}
      textAnchor="middle"
      dy="0.35em"
      fontSize={meret}
      fontWeight={600}
      fill={szin}
    >
      {szoveg}
    </text>
  )
}
