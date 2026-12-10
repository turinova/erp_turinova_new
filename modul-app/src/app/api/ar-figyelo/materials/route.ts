import { NextResponse } from 'next/server'

import { AR_FIGYELO_PAGE } from '@/lib/ar-figyelo/types'
import { getSessionUser } from '@/lib/auth/session'
import {
  searchAccessoriesForSelect,
  searchLinearMaterialsForSelect
} from '@/lib/ar-figyelo/material-select-search'
import { searchSheetMaterialsForOpti } from '@/lib/search/select-search'
import { createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const user = await getSessionUser()
  if (!user?.tenantId || !user.allowedPages.includes(AR_FIGYELO_PAGE)) {
    return NextResponse.json({ error: 'Nincs jogosultság.' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const kind = searchParams.get('kind')
  const q = searchParams.get('q')?.trim() ?? ''
  const limit = Math.min(80, Math.max(1, Number(searchParams.get('limit')) || 40))

  if (kind !== 'sheet' && kind !== 'linear' && kind !== 'accessory') {
    return NextResponse.json(
      { error: 'Adj meg kind=sheet, kind=linear vagy kind=accessory.' },
      { status: 400 }
    )
  }

  const supabase = await createClient()
  if (!supabase) {
    return NextResponse.json(
      { error: 'Nincs adatbázis kapcsolat.' },
      { status: 503 }
    )
  }

  try {
    if (kind === 'sheet') {
      const rows = await searchSheetMaterialsForOpti(
        supabase,
        user.tenantId,
        q,
        limit
      )
      return NextResponse.json({
        rows: rows.map((r) => ({
          id: r.id,
          name: r.name,
          hint: [r.machine_code.trim() || null, `${r.thickness_mm} mm`]
            .filter(Boolean)
            .join(' · '),
          group: r.manufacturer_name
        }))
      })
    }

    if (kind === 'accessory') {
      const rows = await searchAccessoriesForSelect(
        supabase,
        user.tenantId,
        q,
        limit
      )
      return NextResponse.json({ rows })
    }

    const rows = await searchLinearMaterialsForSelect(
      supabase,
      user.tenantId,
      q,
      limit
    )
    return NextResponse.json({ rows })
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Nem sikerült a keresés.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
