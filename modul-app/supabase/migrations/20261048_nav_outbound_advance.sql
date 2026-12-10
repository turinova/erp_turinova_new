-- Előleg / végszámla oszlopok (NAV InvoiceData advanceData).
-- Megjegyzés: a modul-app UI/sync előleg-követés elengedve; az oszlopok ártalmatlanok / későbbi használatra.

alter table public.nav_outbound_digests
  add column if not exists is_advance boolean;

alter table public.nav_outbound_digests
  add column if not exists customer_name text;

alter table public.nav_outbound_digests
  add column if not exists advance_original_invoice text;

alter table public.nav_outbound_digests
  add column if not exists advance_payment_date date;

alter table public.nav_outbound_digests
  add column if not exists advance_enriched_at timestamptz;

comment on column public.nav_outbound_digests.is_advance is
  'Tiszta előlegszámla: advanceIndicator=true és nincs saját advanceOriginalInvoice.';

comment on column public.nav_outbound_digests.advance_original_invoice is
  'Végszámla / beszámítás: a hivatkozott előlegszámla sorszáma (advanceOriginalInvoice).';

comment on column public.nav_outbound_digests.customer_name is
  'NAV InvoiceData customerName (ha kitöltött).';

create index if not exists nav_outbound_digests_tenant_advance_idx
  on public.nav_outbound_digests (tenant_id, invoice_issue_date desc)
  where is_advance is true;

create index if not exists nav_outbound_digests_tenant_adv_orig_idx
  on public.nav_outbound_digests (tenant_id, advance_original_invoice)
  where advance_original_invoice is not null;

create index if not exists nav_outbound_digests_tenant_adv_enrich_null_idx
  on public.nav_outbound_digests (tenant_id, invoice_issue_date desc)
  where advance_enriched_at is null;

-- Kézi lezárás (visszatérítés / elállás / téves jelölés)
create table if not exists public.nav_advance_manual_closes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  invoice_number text not null,
  reason text not null,
  closed_by uuid references auth.users (id) on delete set null,
  closed_at timestamptz not null default now(),
  unique (tenant_id, invoice_number)
);

create index if not exists nav_advance_manual_closes_tenant_idx
  on public.nav_advance_manual_closes (tenant_id, closed_at desc);

comment on table public.nav_advance_manual_closes is
  'Nyitott előleg kézi lezárása — sync nem nyitja újra.';

alter table public.nav_advance_manual_closes enable row level security;

drop policy if exists nav_advance_manual_closes_select_member on public.nav_advance_manual_closes;
create policy nav_advance_manual_closes_select_member
  on public.nav_advance_manual_closes for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists nav_advance_manual_closes_insert_writer on public.nav_advance_manual_closes;
create policy nav_advance_manual_closes_insert_writer
  on public.nav_advance_manual_closes for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists nav_advance_manual_closes_update_writer on public.nav_advance_manual_closes;
create policy nav_advance_manual_closes_update_writer
  on public.nav_advance_manual_closes for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

drop policy if exists nav_advance_manual_closes_delete_writer on public.nav_advance_manual_closes;
create policy nav_advance_manual_closes_delete_writer
  on public.nav_advance_manual_closes for delete to authenticated
  using (public.can_write_tenant(tenant_id));
