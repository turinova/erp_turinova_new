import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { LinearMaterialForm } from '@/components/linear-materials/linear-material-form'
import { listMapsForMaterial } from '@/lib/ar-figyelo/material-maps'
import { getSessionUser } from '@/lib/auth/session'
import { tenantHasBeszerzes } from '@/lib/beszerzes/entitlement'
import {
  getLinearMaterial,
  listManufacturerOptions,
  listTaxRateOptions
} from '@/lib/linear-materials/queries'
import { namedEntityTabTitle } from '@/lib/seo/tab-titles'
import { getLinearProcurementStock } from '@/lib/stock/material-panel'
import { listActiveSuppliersForSelect } from '@/lib/suppliers/queries'
import { createClient } from '@/lib/supabase/server'

type Params = Promise<{ id: string }>

export async function generateMetadata({
  params
}: {
  params: Params
}): Promise<Metadata> {
  const { id } = await params
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return { title: 'Szálas anyag' }
  }
  const supabase = await createClient()
  if (!supabase) return { title: 'Szálas anyag' }
  const label = await namedEntityTabTitle(
    supabase,
    'linear_materials',
    user.tenantId,
    id
  )
  return { title: label ?? 'Szálas anyag' }
}

export default async function EditSzalasAnyagPage({
  params
}: {
  params: Params
}) {
  const { id } = await params
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) notFound()

  const canWrite = Boolean(user.role && user.role !== 'viewer')
  const supabase = await createClient()
  if (!supabase) notFound()

  const [
    row,
    manufacturers,
    taxRates,
    hasBeszerzes,
    supplierMaps,
    supplierOptions
  ] = await Promise.all([
    getLinearMaterial(supabase, user.tenantId, id),
    listManufacturerOptions(supabase, user.tenantId),
    listTaxRateOptions(supabase, user.tenantId),
    tenantHasBeszerzes(supabase, user.tenantId),
    listMapsForMaterial(supabase, user.tenantId, 'linear', id).catch(
      () => []
    ),
    listActiveSuppliersForSelect(supabase, user.tenantId).catch(() => [])
  ])

  if (!row) notFound()

  let procurementStock = null
  if (hasBeszerzes) {
    try {
      procurementStock = await getLinearProcurementStock(
        supabase,
        user.tenantId,
        id
      )
    } catch (err) {
      console.error('linear procurement stock', err)
    }
  }

  return (
    <Suspense fallback={null}>
      <LinearMaterialForm
        mode="edit"
        initial={row}
        tenantId={user.tenantId}
        manufacturers={manufacturers}
        taxRates={taxRates}
        canWrite={canWrite}
        procurementStock={procurementStock}
        supplierMaps={supplierMaps}
        supplierOptions={supplierOptions.map((s) => ({
          id: s.id,
          name: s.name
        }))}
      />
    </Suspense>
  )
}
