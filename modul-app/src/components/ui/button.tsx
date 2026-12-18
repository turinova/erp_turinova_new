import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'

import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-[13px] font-medium transition-colors duration-fast ease-flat disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-white hover:bg-primary-hover',
        secondary:
          'border border-border bg-surface text-ink hover:bg-subtle',
        ghost: 'bg-transparent text-ink-secondary hover:bg-subtle hover:text-ink',
        danger: 'bg-danger text-white hover:bg-danger-ink',
        /** StatusBadge solid tonok — Következő lépés (cél-státusz). */
        success: 'bg-success text-white hover:bg-success/90',
        warning: 'bg-warning text-white hover:bg-warning/90',
        info: 'bg-info text-white hover:bg-info/90',
        /** Szabástérkép / Munkalap — status active (lila), nem pipeline-szín. */
        active: 'bg-active text-white hover:bg-active/90',
        activeOutline:
          'border border-active/40 bg-surface text-active-ink hover:bg-active-soft',
        dangerOutline:
          'border border-danger/40 bg-surface text-danger-ink hover:bg-danger-soft'
      },
      size: {
        sm: 'h-7 min-h-7 px-2.5 text-hint',
        md: 'h-8 min-h-8 px-3',
        lg: 'h-9 min-h-9 px-3.5'
      }
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md'
    }
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      loading = false,
      disabled,
      type = 'button',
      children,
      ...props
    },
    ref
  ) => {
    return (
      <button
        type={type}
        className={cn(buttonVariants({ variant, size }), className)}
        ref={ref}
        disabled={disabled || loading}
        {...props}
      >
        {loading ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
        ) : null}
        {children}
      </button>
    )
  }
)
Button.displayName = 'Button'

export { Button, buttonVariants }
