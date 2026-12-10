-- Demó A4 lap: 6 termék egy sorban col 0..5 volt 3 oszlopos rácson.
-- Kilógó cellák (col >= cols) → következő sorra (row 1, col 0..2).

update public.a4_barcode_sheet_cells c
set
  row_i = 1,
  col_i = c.col_i - s.cols,
  updated_at = now()
from public.a4_barcode_sheets s
join public.tenants t on t.id = s.tenant_id
join public.product_plans p on p.id = t.plan_id
where c.sheet_id = s.id
  and c.tenant_id = s.tenant_id
  and s.deleted_at is null
  and p.key = 'ingyenes'
  and c.row_i = 0
  and c.col_i >= s.cols;
