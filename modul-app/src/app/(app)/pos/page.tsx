import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PosClient } from '@/components/pos/pos-client'
import { getSessionUser } from '@/lib/auth/session'
import { listCustomersForSelect } from '@/lib/customers/queries'
import { listActiveFeeTypeOptions } from '@/lib/fee-types/queries'
import { tenantHasLapszabaszat } from '@/lib/lapszabaszat/entitlement'
import { listActivePaymentMethods } from '@/lib/payment-methods/queries'
import { pathIsAllowed } from '@/lib/permissions/pages'
import { PDA_POS_PAGE } from '@/lib/pos/pda-types'
import { tenantHasPdaPos } from '@/lib/pos/pda-entitlement'
import { posMaterialAccessFromPages } from '@/lib/pos/material-access'
import { getOrCreatePosSettings } from '@/lib/pos/settings'
import { toPublicPosConfig } from '@/lib/pos/settings-types'
import { listPosRegisters } from '@/lib/pos/shifts'
import { createClient } from '@/lib/supabase/server'
import { listActiveWarehouses } from '@/lib/warehouses/queries'

export const metadata: Metadata = { title: 'POS' }

export default async function PosPage() {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) notFound()

  const canWrite = Boolean(user.role && user.role !== 'viewer')
  const supabase = await createClient()
  if (!supabase) notFound()

  const [
    warehouses,
    customers,
    paymentMethods,
    feeTypes,
    registers,
    settings,
    hasLapszabaszat,
    hasPdaAddon
  ] = await Promise.all([
    listActiveWarehouses(supabase, user.tenantId),
    listCustomersForSelect(supabase, user.tenantId),
    listActivePaymentMethods(supabase, user.tenantId),
    listActiveFeeTypeOptions(supabase, user.tenantId),
    listPosRegisters(supabase, user.tenantId),
    getOrCreatePosSettings(supabase, user.tenantId).catch(() => null),
    tenantHasLapszabaszat(supabase, user.tenantId),
    tenantHasPdaPos(supabase, user.tenantId)
  ])

  const pages = user.allowedPages
  const { canSheet, canLinear } = posMaterialAccessFromPages(
    hasLapszabaszat,
    pages
  )
  const hasPdaPos =
    hasPdaAddon && pathIsAllowed(PDA_POS_PAGE, pages)

  /** Készlet UI csak ha van nyitó vagy mozgások jog (haladó készlet). */
  const showStockUi =
    pathIsAllowed('/keszlet/nyito', pages) ||
    pathIsAllowed('/keszlet/mozgasok', pages)
  const showCustomerOrderLink = pathIsAllowed('/ugyfelrendelesek', pages)
  const canOpenSales = pathIsAllowed('/ertekesitesek', pages)
  const exitHref = canOpenSales ? '/ertekesitesek' : '/home'
  const canInvoice = pathIsAllowed('/beallitasok/szamlazas', pages)

  return (
    <PosClient
      warehouses={warehouses}
      registers={registers}
      customers={customers}
      paymentMethods={paymentMethods}
      feeTypes={feeTypes}
      canWrite={canWrite}
      posConfig={toPublicPosConfig(settings)}
      canSheet={canSheet}
      canLinear={canLinear}
      hasPdaPos={hasPdaPos}
      showStockUi={showStockUi}
      showCustomerOrderLink={showCustomerOrderLink}
      canOpenSales={canOpenSales}
      exitHref={exitHref}
      canInvoice={canInvoice}
    />
  )
}
