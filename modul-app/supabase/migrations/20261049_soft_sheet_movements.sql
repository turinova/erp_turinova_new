-- Soft készlet (bútorlap): NAV bejövő párosított sorokból közelítő egyenleg.
-- Nem ír sheet_stock_movements-be. OUT (opti_order) schema-kész, írás később.

create table if not exists public.soft_sheet_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  sheet_material_id uuid not null references public.sheet_materials (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  qty_sheets numeric(14, 4) not null check (qty_sheets > 0),
  source_type text not null
    check (source_type in ('nav_inbound', 'opti_order', 'manual_soft')),
  source_id uuid,
  price_watch_line_id uuid unique references public.price_watch_lines (id) on delete set null,
  supplier_id uuid references public.suppliers (id) on delete set null,
  invoice_number text,
  batch_index text,
  line_index integer,
  invoice_date date,
  quote_id uuid,
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);

comment on table public.soft_sheet_movements is
  'Soft készlet mozgások (számla szerinti bútorlap). Hivatalos raktár = sheet_stock_movements.';

-- Idempotens Opti OUT (egy quote × anyag)
create unique index if not exists soft_sheet_movements_opti_out_uidx
  on public.soft_sheet_movements (tenant_id, source_type, source_id, sheet_material_id)
  where source_type = 'opti_order'
    and direction = 'out'
    and source_id is not null;

create index if not exists soft_sheet_movements_tenant_material_idx
  on public.soft_sheet_movements (tenant_id, sheet_material_id, created_at desc);

create index if not exists soft_sheet_movements_tenant_created_idx
  on public.soft_sheet_movements (tenant_id, created_at desc);

alter table public.soft_sheet_movements enable row level security;

drop policy if exists soft_sheet_movements_select_member on public.soft_sheet_movements;
create policy soft_sheet_movements_select_member
  on public.soft_sheet_movements for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists soft_sheet_movements_insert_writer on public.soft_sheet_movements;
create policy soft_sheet_movements_insert_writer
  on public.soft_sheet_movements for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists soft_sheet_movements_update_writer on public.soft_sheet_movements;
create policy soft_sheet_movements_update_writer
  on public.soft_sheet_movements for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

drop policy if exists soft_sheet_movements_delete_writer on public.soft_sheet_movements;
create policy soft_sheet_movements_delete_writer
  on public.soft_sheet_movements for delete to authenticated
  using (public.can_write_tenant(tenant_id));
