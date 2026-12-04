-- Kimenő számla fizetési mód (NAV InvoiceData <paymentMethod>)
-- Forgalom: napi KP/kártya = OPG + számla bruttó payment_method szerint.

alter table public.nav_outbound_digests
  add column if not exists payment_method text;

alter table public.nav_outbound_digests
  add column if not exists payment_method_synced_at timestamptz;

comment on column public.nav_outbound_digests.payment_method is
  'NAV InvoiceData paymentMethod: CASH|CARD|TRANSFER|OTHER|VOUCHER';

create index if not exists nav_outbound_digests_tenant_pay_null_idx
  on public.nav_outbound_digests (tenant_id, invoice_issue_date)
  where payment_method is null;
