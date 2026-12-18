'use client'

import { cn } from '@/lib/utils'

type SliderProps = {
  className?: string
  min: number
  max: number
  step?: number
  value: number[]
  onValueChange: (value: number[]) => void
  'aria-label'?: string
  disabled?: boolean
}

export function Slider({
  className,
  min,
  max,
  step = 1,
  value,
  onValueChange,
  'aria-label': ariaLabel,
  disabled
}: SliderProps) {
  const current = value[0] ?? min
  return (
    <input
      type="range"
      role="slider"
      className={cn(
        'h-8 w-full cursor-pointer appearance-none bg-transparent accent-[var(--primary,#18181B)] disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      min={min}
      max={Math.max(min, max)}
      step={step}
      value={current}
      disabled={disabled || max <= min}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={current}
      onChange={(e) => onValueChange([Number(e.target.value)])}
    />
  )
}
