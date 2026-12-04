-- Ár figyelő: csoportkulcs + felhasználói ignore minták (zaj / „mindig kihagy”).

alter table public.material_price_proposals
  add column if not exists group_key text;

comment on column public.material_price_proposals.group_key is
  'Párosító csoport: code:SKU vagy desc:normalizált név.';

create index if not exists material_price_proposals_tenant_group_pending_idx
  on public.material_price_proposals (tenant_id, status, group_key)
  where status in ('needs_match', 'pending');

create table if not exists public.supplier_ar_figyelo_ignores (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  pattern text not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tenant_id, supplier_id, pattern)
);

comment on table public.supplier_ar_figyelo_ignores is
  'Ár figyelő: tételnév/kód minta — sync skip (user „mindig hagyjuk ki”).';

create index if not exists supplier_ar_figyelo_ignores_tenant_supplier_idx
  on public.supplier_ar_figyelo_ignores (tenant_id, supplier_id);

alter table public.supplier_ar_figyelo_ignores enable row level security;

drop policy if exists supplier_ar_figyelo_ignores_select_member
  on public.supplier_ar_figyelo_ignores;
create policy supplier_ar_figyelo_ignores_select_member
  on public.supplier_ar_figyelo_ignores for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists supplier_ar_figyelo_ignores_insert_writer
  on public.supplier_ar_figyelo_ignores;
create policy supplier_ar_figyelo_ignores_insert_writer
  on public.supplier_ar_figyelo_ignores for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists supplier_ar_figyelo_ignores_delete_writer
  on public.supplier_ar_figyelo_ignores;
create policy supplier_ar_figyelo_ignores_delete_writer
  on public.supplier_ar_figyelo_ignores for delete to authenticated
  using (public.can_write_tenant(tenant_id));
