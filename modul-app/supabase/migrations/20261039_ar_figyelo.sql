-- Ár figyelő: NAV bejövő tétel → sheet/linear purchase_price_net javaslat (ember dönt).
-- Accessories: material_kind váz (engine később). Manuális futtatás OK.

-- ---------------------------------------------------------------------------
-- 1) Beszállító watch flag
-- ---------------------------------------------------------------------------
alter table public.suppliers
  add column if not exists price_watch boolean not null default false;

comment on column public.suppliers.price_watch is
  'Ár figyelő: bejövő NAV számlák tételeiből javaslat a törzsárra.';

create index if not exists suppliers_tenant_price_watch_idx
  on public.suppliers (tenant_id)
  where deleted_at is null and price_watch = true;

-- ---------------------------------------------------------------------------
-- 2) Külső kód → anyag map
-- ---------------------------------------------------------------------------
create table if not exists public.supplier_material_maps (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  external_code text not null,
  material_kind text not null
    check (material_kind in ('sheet', 'linear', 'accessory')),
  material_id uuid not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tenant_id, supplier_id, external_code)
);

create index if not exists supplier_material_maps_tenant_supplier_idx
  on public.supplier_material_maps (tenant_id, supplier_id);

create index if not exists supplier_material_maps_material_idx
  on public.supplier_material_maps (tenant_id, material_kind, material_id);

alter table public.supplier_material_maps enable row level security;

drop policy if exists supplier_material_maps_select_member on public.supplier_material_maps;
create policy supplier_material_maps_select_member
  on public.supplier_material_maps for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists supplier_material_maps_insert_writer on public.supplier_material_maps;
create policy supplier_material_maps_insert_writer
  on public.supplier_material_maps for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists supplier_material_maps_update_writer on public.supplier_material_maps;
create policy supplier_material_maps_update_writer
  on public.supplier_material_maps for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

drop policy if exists supplier_material_maps_delete_writer on public.supplier_material_maps;
create policy supplier_material_maps_delete_writer
  on public.supplier_material_maps for delete to authenticated
  using (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 3) Bejövő számla tételek (watched beszállítók)
-- ---------------------------------------------------------------------------
create table if not exists public.nav_inbound_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  invoice_number text not null,
  batch_index text not null default '',
  supplier_tax_number text,
  supplier_name text,
  invoice_issue_date date,
  invoice_operation text,
  line_index integer not null,
  description text,
  quantity numeric(18, 4),
  unit_of_measure text,
  unit_price_net numeric(18, 4),
  line_net_huf numeric(18, 2),
  product_codes jsonb not null default '[]'::jsonb,
  synced_at timestamptz not null default now(),
  unique (tenant_id, invoice_number, batch_index, line_index)
);

create index if not exists nav_inbound_invoice_lines_tenant_issue_idx
  on public.nav_inbound_invoice_lines (tenant_id, invoice_issue_date desc);

create index if not exists nav_inbound_invoice_lines_tenant_supplier_tax_idx
  on public.nav_inbound_invoice_lines (tenant_id, supplier_tax_number);

alter table public.nav_inbound_invoice_lines enable row level security;

drop policy if exists nav_inbound_invoice_lines_select_member on public.nav_inbound_invoice_lines;
create policy nav_inbound_invoice_lines_select_member
  on public.nav_inbound_invoice_lines for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists nav_inbound_invoice_lines_insert_writer on public.nav_inbound_invoice_lines;
create policy nav_inbound_invoice_lines_insert_writer
  on public.nav_inbound_invoice_lines for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists nav_inbound_invoice_lines_update_writer on public.nav_inbound_invoice_lines;
create policy nav_inbound_invoice_lines_update_writer
  on public.nav_inbound_invoice_lines for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 4) Árjavaslatok
-- ---------------------------------------------------------------------------
create table if not exists public.material_price_proposals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  supplier_id uuid references public.suppliers (id) on delete set null,
  material_kind text not null
    check (material_kind in ('sheet', 'linear', 'accessory')),
  material_id uuid,
  invoice_line_id uuid references public.nav_inbound_invoice_lines (id) on delete cascade,
  invoice_number text not null,
  invoice_issue_date date,
  line_description text,
  old_price_net numeric(12, 0),
  proposed_price_net numeric(12, 0),
  price_unit text not null default 'ft_m2'
    check (price_unit in ('ft_m2', 'ft_m', 'ft_db', 'unknown')),
  delta_pct numeric(10, 2),
  status text not null default 'pending'
    check (status in (
      'pending',
      'accepted',
      'dismissed',
      'needs_match',
      'skipped_noise'
    )),
  skip_reason text,
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, invoice_line_id)
);

create index if not exists material_price_proposals_tenant_status_idx
  on public.material_price_proposals (tenant_id, status, created_at desc);

create index if not exists material_price_proposals_tenant_material_idx
  on public.material_price_proposals (tenant_id, material_kind, material_id)
  where material_id is not null;

create unique index if not exists material_price_proposals_one_pending_material_uidx
  on public.material_price_proposals (tenant_id, material_kind, material_id)
  where status = 'pending' and material_id is not null;

alter table public.material_price_proposals enable row level security;

drop policy if exists material_price_proposals_select_member on public.material_price_proposals;
create policy material_price_proposals_select_member
  on public.material_price_proposals for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists material_price_proposals_insert_writer on public.material_price_proposals;
create policy material_price_proposals_insert_writer
  on public.material_price_proposals for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists material_price_proposals_update_writer on public.material_price_proposals;
create policy material_price_proposals_update_writer
  on public.material_price_proposals for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 5) Ártörténet (elfogadáskor)
-- ---------------------------------------------------------------------------
create table if not exists public.material_price_history (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  material_kind text not null
    check (material_kind in ('sheet', 'linear', 'accessory')),
  material_id uuid not null,
  old_price_net numeric(12, 0),
  new_price_net numeric(12, 0) not null,
  price_unit text not null default 'ft_m2',
  invoice_number text,
  proposal_id uuid references public.material_price_proposals (id) on delete set null,
  recalc_sell boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists material_price_history_tenant_material_idx
  on public.material_price_history (tenant_id, material_kind, material_id, created_at desc);

alter table public.material_price_history enable row level security;

drop policy if exists material_price_history_select_member on public.material_price_history;
create policy material_price_history_select_member
  on public.material_price_history for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists material_price_history_insert_writer on public.material_price_history;
create policy material_price_history_insert_writer
  on public.material_price_history for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 6) Page access — Ár figyelő (Pult, Scanner alatt)
-- ---------------------------------------------------------------------------
insert into public.product_features (key, label, category, page_key, sort_order)
values
  (
    '/ar-figyelo',
    'Ár figyelő',
    'Pult',
    '/ar-figyelo',
    66
  )
on conflict (key) do update
set
  label = excluded.label,
  category = excluded.category,
  page_key = excluded.page_key,
  sort_order = excluded.sort_order,
  active = true;

insert into public.product_plan_features (plan_id, feature_key)
select p.id, '/ar-figyelo'
from public.product_plans p
where p.key = 'alap'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, '/ar-figyelo'
from public.tenants t
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id,
  membership_id,
  page_key,
  can_access
)
select distinct on (a.membership_id)
  a.tenant_id,
  a.membership_id,
  '/ar-figyelo',
  true
from public.tenant_membership_page_access a
where a.page_key in ('/beszallitok', '/beszallitoi-rendelesek', '/scanner')
  and a.can_access = true
order by a.membership_id
on conflict (membership_id, page_key) do update
set
  can_access = true,
  updated_at = now();
