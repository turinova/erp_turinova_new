import { StatusBadge } from '@/components/patterns/status-badge'
import { meters } from '@/components/gyartas/gyartas-view'

/** Lap, alján vastag éllel — ugyanaz a jel, mint a szeletek sötét csíkja. */
function EdgeIcon() {
  return (
    <svg aria-hidden viewBox="0 0 18 18" fill="none" className="size-[14px]">
      <rect
        x="1.5"
        y="2"
        width="15"
        height="10"
        rx="2"
        fill="currentColor"
        opacity=".35"
      />
      <rect
        x="1.5"
        y="11.5"
        width="15"
        height="4.5"
        rx="1"
        fill="currentColor"
      />
    </svg>
  )
}

export function EdgeBadge({ edgeM }: { edgeM: number }) {
  if (edgeM <= 0) {
    return (
      <span className="mt-1 block text-hint leading-5 text-ink-muted">
        Nincs élzárás
      </span>
    )
  }
  return (
    <span
      className="mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12.5px] font-semibold tabular-nums text-[var(--m-deep)]"
      style={{ backgroundColor: 'var(--m-tint)' }}
    >
      <EdgeIcon />
      Él {meters(edgeM)} m
    </span>
  )
}

export function EdgeLegend() {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-hint text-ink-muted">
      <span className="flex items-center gap-2">
        <span
          aria-hidden
          className="h-[14px] w-5 rounded-sm border-b-[4px] border-ink bg-ink/25"
        />
        Élzárás is van
      </span>
      <span className="flex items-center gap-2">
        <span aria-hidden className="h-[14px] w-5 rounded-sm bg-ink/25" />
        Csak szabás
      </span>
      <span className="flex items-center gap-2">
        <span
          aria-hidden
          className="h-[14px] w-5 rounded-sm border-t-[4px] border-danger bg-ink/25"
        />
        Késik (ígért kész)
      </span>
      <StatusBadge tone="neutral" variant="outline">
        Szelet = szabás fm
      </StatusBadge>
    </div>
  )
}
