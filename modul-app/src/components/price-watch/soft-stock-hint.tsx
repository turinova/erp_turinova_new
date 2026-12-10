'use client'

import Link from 'next/link'

type Props = {
  sheetMaterialId: string
  materialName: string
  softQty: number
  estimatedValueHuf?: number | null
}

function fmtQty(n: number): string {
  return new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 2 }).format(n)
}

function fmtValue(n: number): string {
  if (Math.abs(n) >= 1_000_000) {
    return `~${(n / 1_000_000).toLocaleString('hu-HU', {
      maximumFractionDigits: 1
    })} M Ft`
  }
  return `~${Math.round(n).toLocaleString('hu-HU')} Ft`
}

export function SoftStockHint({
  sheetMaterialId,
  softQty,
  estimatedValueHuf
}: Props) {
  const valuePart =
    estimatedValueHuf != null && Number.isFinite(estimatedValueHuf)
      ? ` · ${fmtValue(estimatedValueHuf)}`
      : ''

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-subtle/40 px-3 py-2">
      <p className="text-hint text-ink">
        <span className="font-medium">Készleten (számla):</span>{' '}
        <span className="tabular-nums">
          {fmtQty(softQty)} db{valuePart}
        </span>
      </p>
      <Link
        href={`/ar-figyelo/mozgasok?material=${encodeURIComponent(sheetMaterialId)}`}
        className="text-hint font-medium text-ink underline-offset-2 hover:underline"
      >
        Részletek
      </Link>
    </div>
  )
}
