import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { SheetMaterialForm } from '@/components/sheet-materials/sheet-material-form'
import { getSessionUser } from '@/lib/auth/session'
import { listMapsForSheetMaterial } from '@/lib/price-watch/queries'
import { tenantHasBeszerzes } from '@/lib/beszerzes/entitlement'
import {
  getSheetMaterial,
  listEquipmentOptions,
  listManufacturerOptions,
  listTaxRateOptions
} from '@/lib/sheet-materials/queries'
import { namedEntityTabTitle } from '@/lib/seo/tab-titles'
import { getSheetProcurementStock } from '@/lib/stock/material-panel'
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
    return { title: 'Táblás anyag' }
  }
  const supabase = await createClient()
  if (!supabase) return { title: 'Táblás anyag' }
  const label = await namedEntityTabTitle(
    supabase,
    'sheet_materials',
    user.tenantId,
    id
  )
  return { title: label ?? 'Táblás anyag' }
}

export default async function EditTablasAnyagPage({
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
    sheet,
    manufacturers,
    taxRates,
    equipment,
    hasBeszerzes,
    supplierMaps,
    supplierOptions,
    watchedSuppliers
  ] = await Promise.all([
    getSheetMaterial(supabase, user.tenantId, id),
    listManufacturerOptions(supabase, user.tenantId),
    listTaxRateOptions(supabase, user.tenantId),
    listEquipmentOptions(supabase, user.tenantId),
    tenantHasBeszerzes(supabase, user.tenantId),
    listMapsForSheetMaterial(supabase, user.tenantId, id).catch(() => []),
    listActiveSuppliersForSelect(supabase, user.tenantId).catch(() => []),
    (async () => {
      const { data } = await supabase
        .from('suppliers')
        .select('id, name')
        .eq('tenant_id', user.tenantId)
        .eq('price_watch', true)
        .is('deleted_at', null)
        .order('name')
      return data ?? []
    })().catch(() => [] as Array<{ id: string; name: string }>)
  ])

  if (!sheet) notFound()

  let procurementStock = null
  if (hasBeszerzes) {
    try {
      procurementStock = await getSheetProcurementStock(
        supabase,
        user.tenantId,
        id
      )
    } catch (err) {
      console.error('sheet procurement stock', err)
    }
  }

  const mapSuppliers =
    watchedSuppliers.length > 0
      ? watchedSuppliers.map((s) => ({
          id: s.id as string,
          name: String(s.name)
        }))
      : supplierOptions.map((s) => ({ id: s.id, name: s.name }))

  return (
    <Suspense fallback={null}>
      <SheetMaterialForm
        mode="edit"
        initial={sheet}
        tenantId={user.tenantId}
        manufacturers={manufacturers}
        taxRates={taxRates}
        equipment={equipment}
        canWrite={canWrite}
        procurementStock={procurementStock}
        supplierMaps={supplierMaps}
        supplierOptions={mapSuppliers}
      />
    </Suspense>
  )
}
