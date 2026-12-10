import Image from 'next/image'
import Link from 'next/link'

import { SUPPORT_EMAIL } from '@/lib/marketing/pricing'

const PRODUCT = [
  { href: '/hogyan-mukodik', label: 'Funkciók' },
  { href: '/kapcsolat', label: 'Kapcsolat' },
  { href: '/ceges-belepes', label: 'Belépés' }
] as const

const LEGAL = [
  { href: '/aszf', label: 'ÁSZF' },
  { href: '/adatkezelesi-tajekoztato', label: 'Adatkezelés' },
  { href: '/impresszum', label: 'Impresszum' }
] as const

const linkClass =
  'text-[13px] text-zinc-500 no-underline transition-colors hover:text-zinc-900'

/** Kompakt Midday/Square footer — nincs glow, pip, várólista, oszlopos dump. */
export function LinkifyFooter() {
  return (
    <footer className="border-t border-zinc-200 bg-white">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-6 py-8 lg:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-xs space-y-2">
            <Link href="/" className="inline-flex no-underline">
              <Image
                src="/images/turinova-logo.png"
                alt="Turinova"
                width={140}
                height={28}
                className="h-7 w-auto"
              />
            </Link>
            <p className="text-[13px] leading-snug text-zinc-500">
              Bolti ERP — pult, készlet, pénzügy.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:items-end">
            <nav
              className="flex flex-wrap gap-x-4 gap-y-1.5 sm:justify-end"
              aria-label="Lábléc navigáció"
            >
              {PRODUCT.map((l) => (
                <Link key={l.href} href={l.href} className={linkClass}>
                  {l.label}
                </Link>
              ))}
            </nav>
            <nav
              className="flex flex-wrap gap-x-4 gap-y-1.5 sm:justify-end"
              aria-label="Jogi"
            >
              {LEGAL.map((l) => (
                <Link key={l.href} href={l.href} className={linkClass}>
                  {l.label}
                </Link>
              ))}
              <a href={`mailto:${SUPPORT_EMAIL}`} className={linkClass}>
                {SUPPORT_EMAIL}
              </a>
            </nav>
          </div>
        </div>

        <p className="border-t border-zinc-100 pt-4 text-[12px] text-zinc-400">
          © {new Date().getFullYear()} Turinova
        </p>
      </div>
    </footer>
  )
}
