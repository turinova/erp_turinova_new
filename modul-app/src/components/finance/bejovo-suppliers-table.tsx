import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow
} from '@/components/patterns/data-table'
import type { BejovoSupplierRow } from '@/lib/nav/types'
import { formatMoneyFt } from '@/lib/sales/parse'

type Props = {
  title: string
  hint?: string
  empty: string
  suppliers: BejovoSupplierRow[]
  footerHint?: string | null
}

export function BejovoSuppliersTable({
  title,
  hint,
  empty,
  suppliers,
  footerHint
}: Props) {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
        <div>
          <h2 className="text-body font-semibold text-ink">{title}</h2>
          {hint ? (
            <p className="text-hint text-ink-muted">{hint}</p>
          ) : null}
        </div>
        {footerHint ? (
          <p className="text-hint text-ink-muted">{footerHint}</p>
        ) : null}
      </div>

      {suppliers.length === 0 ? (
        <p className="rounded-md border border-dashed border-border bg-subtle px-4 py-8 text-body text-ink-secondary">
          {empty}
        </p>
      ) : (
        <DataTable>
          <DataTableHead>
            <DataTableRow>
              <DataTableHeaderCell>Beszállító</DataTableHeaderCell>
              <DataTableHeaderCell align="right">%</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Db</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Nettó</DataTableHeaderCell>
              <DataTableHeaderCell align="right">ÁFA</DataTableHeaderCell>
            </DataTableRow>
          </DataTableHead>
          <DataTableBody>
            {suppliers.map((s) => (
              <DataTableRow key={s.key}>
                <DataTableCell>
                  <div className="min-w-0">
                    <p className="truncate text-body text-ink">{s.label}</p>
                    {s.taxNumber ? (
                      <p className="truncate text-hint text-ink-muted">
                        {s.taxNumber}
                      </p>
                    ) : null}
                  </div>
                </DataTableCell>
                <DataTableCell align="right" className="tabular-nums">
                  {s.sharePct}%
                </DataTableCell>
                <DataTableCell align="right" className="tabular-nums">
                  {s.invoiceCount}
                </DataTableCell>
                <DataTableCell align="right" className="tabular-nums">
                  {formatMoneyFt(s.invoiceNet)} Ft
                </DataTableCell>
                <DataTableCell align="right" className="tabular-nums">
                  {formatMoneyFt(s.invoiceVat)} Ft
                </DataTableCell>
              </DataTableRow>
            ))}
          </DataTableBody>
        </DataTable>
      )}
    </section>
  )
}
