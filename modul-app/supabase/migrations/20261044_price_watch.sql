-- Price watch v3: tiszta lap. Csak táblás + szálas.
-- A 20261039–20261043 Ár figyelő objektumok már bent vannak → DROP, majd új séma.
-- suppliers.price_watch MARAD.
-- Manuális futtatás OK.

-- ---------------------------------------------------------------------------
-- 0) Régi Ár figyelő szemét
-- ---------------------------------------------------------------------------
drop table if exists public.material_price_proposals cascade;
drop table if exists public.material_price_history cascade;
drop table if exists public.supplier_material_maps cascade;
drop table if exists public.supplier_ar_figyelo_ignores cascade;
drop table if exists public.ar_figyelo_settings cascade;
drop table if exists public.ar_figyelo_runs cascade;
drop table if exists public.nav_inbound_invoice_lines cascade;

alter table public.suppliers drop column if exists ar_profile;

-- price_watch biztosan megvan (ha valaki üres DB-ről indulna a 39 nélkül)
alter table public.suppliers
  add column if not exists price_watch boolean not null default false;

comment on column public.suppliers.price_watch is
  'Ár figyelő: ennek a beszállítónak a bejövő számláit figyeljük (táblás/szálas).';

create index if not exists suppliers_tenant_price_watch_idx
  on public.suppliers (tenant_id)
  where deleted_at is null and price_watch = true;

-- ---------------------------------------------------------------------------
-- 1) Beszállítói számlaszabály (skálázható olvasó)
-- ---------------------------------------------------------------------------
create table if not exists public.price_watch_rules (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  rules jsonb not null default '{}'::jsonb,
  source text not null default 'manual'
    check (source in ('preset', 'detected', 'manual')),
  detected_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users (id) on delete set null,
  last_unread_pct numeric(5, 2),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, supplier_id)
);

comment on table public.price_watch_rules is
  'Ár figyelő: beszállítónkénti számlaszabály (kulcs, egységek, kihagyók).';

alter table public.price_watch_rules enable row level security;

drop policy if exists price_watch_rules_select_member on public.price_watch_rules;
create policy price_watch_rules_select_member
  on public.price_watch_rules for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists price_watch_rules_insert_writer on public.price_watch_rules;
create policy price_watch_rules_insert_writer
  on public.price_watch_rules for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists price_watch_rules_update_writer on public.price_watch_rules;
create policy price_watch_rules_update_writer
  on public.price_watch_rules for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

drop policy if exists price_watch_rules_delete_writer on public.price_watch_rules;
create policy price_watch_rules_delete_writer
  on public.price_watch_rules for delete to authenticated
  using (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 2) Megtanult párosítások
-- ---------------------------------------------------------------------------
create table if not exists public.price_watch_maps (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  key text not null,
  kind text check (kind is null or kind in ('sheet', 'linear')),
  material_id uuid,
  ignored boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tenant_id, supplier_id, key),
  check (
    (ignored = true and material_id is null)
    or (ignored = false and material_id is not null and kind is not null)
  )
);

create index if not exists price_watch_maps_tenant_supplier_idx
  on public.price_watch_maps (tenant_id, supplier_id);

create index if not exists price_watch_maps_material_idx
  on public.price_watch_maps (tenant_id, kind, material_id)
  where material_id is not null;

alter table public.price_watch_maps enable row level security;

drop policy if exists price_watch_maps_select_member on public.price_watch_maps;
create policy price_watch_maps_select_member
  on public.price_watch_maps for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists price_watch_maps_insert_writer on public.price_watch_maps;
create policy price_watch_maps_insert_writer
  on public.price_watch_maps for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists price_watch_maps_update_writer on public.price_watch_maps;
create policy price_watch_maps_update_writer
  on public.price_watch_maps for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

drop policy if exists price_watch_maps_delete_writer on public.price_watch_maps;
create policy price_watch_maps_delete_writer
  on public.price_watch_maps for delete to authenticated
  using (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 3) Olvasott számlasorok
-- ---------------------------------------------------------------------------
create table if not exists public.price_watch_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  invoice_number text not null,
  batch_index text not null default '',
  invoice_date date,
  line_index integer not null,
  description text,
  qty numeric(14, 4),
  uom_raw text,
  unit_price_huf numeric(14, 4),
  line_net_huf numeric(14, 4),
  product_code text,
  key text,
  kind text check (kind is null or kind in ('sheet', 'linear')),
  unit text check (unit is null or unit in ('sheet', 'strand', 'fm', 'm2')),
  decor text,
  length_mm integer,
  width_mm integer,
  thickness_mm numeric(8, 2),
  skip_reason text,
  created_at timestamptz not null default now(),
  unique (tenant_id, invoice_number, batch_index, line_index)
);

create index if not exists price_watch_lines_tenant_date_idx
  on public.price_watch_lines (tenant_id, invoice_date desc nulls last);

create index if not exists price_watch_lines_tenant_supplier_key_idx
  on public.price_watch_lines (tenant_id, supplier_id, key)
  where key is not null and skip_reason is null;

alter table public.price_watch_lines enable row level security;

drop policy if exists price_watch_lines_select_member on public.price_watch_lines;
create policy price_watch_lines_select_member
  on public.price_watch_lines for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists price_watch_lines_insert_writer on public.price_watch_lines;
create policy price_watch_lines_insert_writer
  on public.price_watch_lines for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists price_watch_lines_update_writer on public.price_watch_lines;
create policy price_watch_lines_update_writer
  on public.price_watch_lines for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 4) Árváltozás javaslatok (ember dönt — soha auto)
-- ---------------------------------------------------------------------------
create table if not exists public.price_watch_changes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  line_id uuid not null references public.price_watch_lines (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  material_kind text not null check (material_kind in ('sheet', 'linear')),
  material_id uuid not null,
  price_per_unit numeric(12, 2) not null,
  price_unit text not null check (price_unit in ('ft_m2', 'ft_m')),
  base_price numeric(12, 2),
  delta_pct numeric(8, 2),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'dismissed', 'superseded', 'suspect')),
  suspect_reason text,
  confirmed_by_previous boolean not null default false,
  invoice_number text not null,
  invoice_date date,
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists price_watch_changes_one_pending_material_uidx
  on public.price_watch_changes (tenant_id, material_kind, material_id)
  where status = 'pending';

create index if not exists price_watch_changes_tenant_status_idx
  on public.price_watch_changes (tenant_id, status, invoice_date desc nulls last);

create index if not exists price_watch_changes_tenant_suspect_idx
  on public.price_watch_changes (tenant_id, updated_at desc)
  where status = 'suspect';

alter table public.price_watch_changes enable row level security;

drop policy if exists price_watch_changes_select_member on public.price_watch_changes;
create policy price_watch_changes_select_member
  on public.price_watch_changes for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists price_watch_changes_insert_writer on public.price_watch_changes;
create policy price_watch_changes_insert_writer
  on public.price_watch_changes for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists price_watch_changes_update_writer on public.price_watch_changes;
create policy price_watch_changes_update_writer
  on public.price_watch_changes for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 5) Árfrissítés napló + visszavonás
-- ---------------------------------------------------------------------------
create table if not exists public.price_watch_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  change_id uuid references public.price_watch_changes (id) on delete set null,
  material_kind text not null check (material_kind in ('sheet', 'linear')),
  material_id uuid not null,
  supplier_id uuid references public.suppliers (id) on delete set null,
  invoice_number text,
  invoice_date date,
  old_purchase_net numeric(12, 0),
  new_purchase_net numeric(12, 0) not null,
  old_sell_net numeric(12, 0),
  new_sell_net numeric(12, 0),
  price_unit text not null check (price_unit in ('ft_m2', 'ft_m')),
  recalc_sell boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  reverted_at timestamptz,
  reverted_by uuid references auth.users (id) on delete set null
);

create index if not exists price_watch_log_tenant_created_idx
  on public.price_watch_log (tenant_id, created_at desc);

create index if not exists price_watch_log_tenant_material_idx
  on public.price_watch_log (tenant_id, material_kind, material_id, created_at desc);

alter table public.price_watch_log enable row level security;

drop policy if exists price_watch_log_select_member on public.price_watch_log;
create policy price_watch_log_select_member
  on public.price_watch_log for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists price_watch_log_insert_writer on public.price_watch_log;
create policy price_watch_log_insert_writer
  on public.price_watch_log for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists price_watch_log_update_writer on public.price_watch_log;
create policy price_watch_log_update_writer
  on public.price_watch_log for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 6) Futás napló (státuszsáv)
-- ---------------------------------------------------------------------------
create table if not exists public.price_watch_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  source text not null check (source in ('cron', 'manual', 'backfill')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  error text,
  invoices integer not null default 0,
  lines integer not null default 0,
  new_pending integer not null default 0,
  new_unknown integer not null default 0,
  new_suspect integer not null default 0
);

create index if not exists price_watch_runs_tenant_started_idx
  on public.price_watch_runs (tenant_id, started_at desc);

alter table public.price_watch_runs enable row level security;

drop policy if exists price_watch_runs_select_member on public.price_watch_runs;
create policy price_watch_runs_select_member
  on public.price_watch_runs for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists price_watch_runs_insert_writer on public.price_watch_runs;
create policy price_watch_runs_insert_writer
  on public.price_watch_runs for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists price_watch_runs_update_writer on public.price_watch_runs;
create policy price_watch_runs_update_writer
  on public.price_watch_runs for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));
