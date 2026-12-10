import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

export const metadata: Metadata = {
  title: 'Számla szerinti mozgások'
}

/** Soft készlet ledger archiválva — docs/68-soft-keszlet-archived.md */
export default function SoftMozgasokArchivedPage() {
  redirect('/ar-figyelo')
}
