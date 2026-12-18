'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'

type ToggleGroupContextValue = {
  value: string
  onValueChange: (value: string) => void
}

const ToggleGroupContext = React.createContext<ToggleGroupContextValue | null>(
  null
)

type ToggleGroupProps = {
  type: 'single'
  value: string
  onValueChange: (value: string) => void
  variant?: 'outline' | 'default'
  className?: string
  children: React.ReactNode
  'aria-label'?: string
}

export function ToggleGroup({
  value,
  onValueChange,
  className,
  children,
  'aria-label': ariaLabel
}: ToggleGroupProps) {
  return (
    <ToggleGroupContext.Provider value={{ value, onValueChange }}>
      <div
        role="radiogroup"
        aria-label={ariaLabel}
        className={cn(
          'inline-flex h-8 items-center rounded-md border border-border bg-surface p-0.5',
          className
        )}
      >
        {children}
      </div>
    </ToggleGroupContext.Provider>
  )
}

type ToggleGroupItemProps = {
  value: string
  className?: string
  title?: string
  children: React.ReactNode
}

export function ToggleGroupItem({
  value,
  className,
  title,
  children
}: ToggleGroupItemProps) {
  const ctx = React.useContext(ToggleGroupContext)
  if (!ctx) throw new Error('ToggleGroupItem must be inside ToggleGroup')
  const selected = ctx.value === value
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      title={title}
      className={cn(
        'inline-flex h-7 items-center justify-center rounded px-3 text-[13px] font-medium transition-colors',
        selected
          ? 'bg-primary text-white'
          : 'text-ink-secondary hover:bg-subtle hover:text-ink',
        className
      )}
      onClick={() => ctx.onValueChange(value)}
    >
      {children}
    </button>
  )
}
