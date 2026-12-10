import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { CustomerForm } from '@/components/customers/customer-form'
import { getSessionUser } from '@/lib/auth/session'
import { pathIsAllowed } from '@/lib/permissions/pages'

export const metadata: Metadata = {
  title: 'Új ügyfél'
}

export default async function NewUgyfelPage() {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) notFound()

  const canWrite = Boolean(user.role && user.role !== 'viewer')
  const pages = user.allowedPages
  const showSmsNotification = pathIsAllowed('/beallitasok/sms', pages)
  const showReviewSms = pathIsAllowed(
    '/beallitasok/google-ertekelesek',
    pages
  )
  const enableTaxpayerLookup = pathIsAllowed(
    '/beallitasok/szamlazas',
    pages
  )

  return (
    <CustomerForm
      mode="create"
      canWrite={canWrite}
      showSmsNotification={showSmsNotification}
      showReviewSms={showReviewSms}
      enableTaxpayerLookup={enableTaxpayerLookup}
    />
  )
}
