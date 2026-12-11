import { formatHuf } from '@/lib/kiosk/mock-data'
import { cn } from '@/lib/utils'

type Props = {
  /** Kedvezményes végösszeg (fizetendő). */
  totalGross: number
  /** Kedvezmény bruttó abszolút (0 = blokk rejtve). */
  discountGross: number
  /** Ha %-os mód, pl. 5. */
  discountPercent?: number | null
  /**
   * full = kosár bal / Adatok nyugta (nagy)
   * compact = shell lábléc (egy sor a végösszeg alatt)
   */
  variant?: 'full' | 'compact'
  className?: string
}

/**
 * Kiosk kedvezmény felfívó árblokk.
 * Eredeti → −kedvezmény → fizetendő.
 */
export function KioskDiscountPriceBlock({
  totalGross,
  discountGross,
  discountPercent,
  variant = 'full',
  className
}: Props) {
  const disc = Math.max(0, Math.round(discountGross))
  if (disc <= 0) return null

  const payable = Math.max(0, Math.round(totalGross))
  const original = payable + disc
  const pct =
    discountPercent != null &&
    Number.isFinite(discountPercent) &&
    discountPercent > 0
      ? discountPercent
      : null

  if (variant === 'compact') {
    return (
      <p
        className={cn(
          'mt-1.5 whitespace-nowrap text-[17px] font-semibold tabular-nums text-success-ink md:text-[18px]',
          className
        )}
      >
        Kedvezmény −{formatHuf(disc)}
        {pct != null ? (
          <span className="font-medium opacity-90"> · −{formatPercent(pct)}</span>
        ) : null}
      </p>
    )
  }

  return (
    <div
      className={cn('space-y-2', className)}
      role="group"
      aria-label={`Kiosk kedvezmény mínusz ${formatHuf(disc)}, fizetendő ${formatHuf(payable)}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[18px] text-ink-secondary">Eredeti ár</span>
        <span className="text-[20px] tabular-nums text-ink-muted line-through decoration-ink-muted/60">
          {formatHuf(original)}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-3 rounded-lg bg-success px-3.5 py-3 shadow-sm">
        <span className="text-[18px] font-semibold text-white">
          Kiosk kedvezmény
          {pct != null ? (
            <span className="ml-1.5 font-medium text-white/90">
              (−{formatPercent(pct)})
            </span>
          ) : null}
        </span>
        <span className="text-[28px] font-semibold tabular-nums leading-none tracking-tight text-white md:text-[32px]">
          −{formatHuf(disc)}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-3 pt-0.5">
        <span className="text-[18px] font-semibold text-ink">Fizetendő</span>
        <span className="text-[40px] font-semibold tabular-nums leading-none tracking-tight text-success-ink md:text-[48px]">
          {formatHuf(payable)}
        </span>
      </div>
    </div>
  )
}

function formatPercent(pct: number): string {
  const rounded = Math.round(pct * 100) / 100
  return `${String(rounded).replace('.', ',')}%`
}
