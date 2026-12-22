import type { SzabasMunkalapAdatok } from '@/lib/quotes/szabas-munkalap-adatok'

export async function fetchSzabasMunkalapAdatok(
  quoteId: string
): Promise<SzabasMunkalapAdatok> {
  const res = await fetch(
    `/api/quotes/szabas-munkalap?quoteId=${encodeURIComponent(quoteId)}`
  )
  const data = (await res.json().catch(() => null)) as
    | { ok: true; adatok: SzabasMunkalapAdatok }
    | { ok: false; message: string }
    | null
  if (!data || !data.ok) {
    throw new Error(
      data && !data.ok
        ? data.message
        : 'A munkalap adatai nem tölthetők be.'
    )
  }
  return data.adatok
}

export async function fetchSzabasElolegFrissen(
  quoteId: string
): Promise<number> {
  const res = await fetch(
    `/api/quotes/szabas-munkalap?quoteId=${encodeURIComponent(quoteId)}&csak=eloleg`
  )
  const data = (await res.json().catch(() => null)) as
    | { ok: true; elolegOsszesen: number }
    | { ok: false; message: string }
    | null
  if (!data || !data.ok) {
    throw new Error(
      data && !data.ok
        ? data.message
        : 'Nem sikerült betölteni a befizetéseket.'
    )
  }
  return data.elolegOsszesen
}
