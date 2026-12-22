import { NextResponse } from 'next/server'

import { getSessionUser } from '@/lib/auth/session'
import {
  loadSzabasElolegFrissen,
  loadSzabasMunkalapAdatok
} from '@/lib/quotes/szabas-munkalap-adatok'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return NextResponse.json(
      { ok: false, message: 'Nincs bejelentkezve.' },
      { status: 401 }
    )
  }

  const url = new URL(request.url)
  const quoteId = url.searchParams.get('quoteId')?.trim() || ''
  if (!quoteId) {
    return NextResponse.json(
      { ok: false, message: 'Hiányzó ajánlat.' },
      { status: 400 }
    )
  }

  const supabase = await createClient()
  if (!supabase) {
    return NextResponse.json(
      { ok: false, message: 'Adatbázis nem elérhető.' },
      { status: 500 }
    )
  }

  if (url.searchParams.get('csak') === 'eloleg') {
    try {
      const elolegOsszesen = await loadSzabasElolegFrissen(
        supabase,
        user.tenantId,
        quoteId
      )
      return NextResponse.json({ ok: true, elolegOsszesen })
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Nem sikerült betölteni a befizetéseket.'
      return NextResponse.json({ ok: false, message }, { status: 500 })
    }
  }

  try {
    const adatok = await loadSzabasMunkalapAdatok(
      supabase,
      user.tenantId,
      quoteId
    )
    return NextResponse.json({ ok: true, adatok })
  } catch (err) {
    console.error('szabas-munkalap', err)
    return NextResponse.json(
      { ok: false, message: 'A munkalap adatai nem tölthetők be.' },
      { status: 500 }
    )
  }
}
