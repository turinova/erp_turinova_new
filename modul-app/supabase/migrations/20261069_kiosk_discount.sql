-- Bolti kiosk kedvezmény (tenant_kiosk_settings).
-- Kiosk Opti ajánlatokon automatikus quote_fees credit sor.

alter table public.tenant_kiosk_settings
  add column if not exists kiosk_discount_enabled boolean not null default false,
  add column if not exists kiosk_discount_mode text not null default 'percent',
  add column if not exists kiosk_discount_percent numeric(5, 2),
  add column if not exists kiosk_discount_fixed_gross integer;

alter table public.tenant_kiosk_settings
  drop constraint if exists tenant_kiosk_settings_kiosk_discount_mode_check;
alter table public.tenant_kiosk_settings
  add constraint tenant_kiosk_settings_kiosk_discount_mode_check
  check (kiosk_discount_mode in ('percent', 'fixed_gross'));

alter table public.tenant_kiosk_settings
  drop constraint if exists tenant_kiosk_settings_kiosk_discount_percent_check;
alter table public.tenant_kiosk_settings
  add constraint tenant_kiosk_settings_kiosk_discount_percent_check
  check (
    kiosk_discount_percent is null
    or (
      kiosk_discount_percent >= 0.01
      and kiosk_discount_percent <= 50
    )
  );

alter table public.tenant_kiosk_settings
  drop constraint if exists tenant_kiosk_settings_kiosk_discount_fixed_check;
alter table public.tenant_kiosk_settings
  add constraint tenant_kiosk_settings_kiosk_discount_fixed_check
  check (
    kiosk_discount_fixed_gross is null
    or kiosk_discount_fixed_gross >= 1
  );

alter table public.tenant_kiosk_settings
  drop constraint if exists tenant_kiosk_settings_kiosk_discount_values_check;
alter table public.tenant_kiosk_settings
  add constraint tenant_kiosk_settings_kiosk_discount_values_check
  check (
    (
      kiosk_discount_enabled = false
      and kiosk_discount_percent is null
      and kiosk_discount_fixed_gross is null
    )
    or (
      kiosk_discount_enabled = true
      and kiosk_discount_mode = 'percent'
      and kiosk_discount_percent is not null
      and kiosk_discount_fixed_gross is null
    )
    or (
      kiosk_discount_enabled = true
      and kiosk_discount_mode = 'fixed_gross'
      and kiosk_discount_fixed_gross is not null
      and kiosk_discount_percent is null
    )
  );

comment on column public.tenant_kiosk_settings.kiosk_discount_enabled is
  'Ha true: kiosk leadéskor / Opti mentéskor automatikus „Kiosk kedvezmény” credit sor.';
comment on column public.tenant_kiosk_settings.kiosk_discount_mode is
  'percent = %-os, fixed_gross = fix Ft bruttó kedvezmény.';
comment on column public.tenant_kiosk_settings.kiosk_discount_percent is
  '0.01–50; csak mode=percent + enabled esetén.';
comment on column public.tenant_kiosk_settings.kiosk_discount_fixed_gross is
  'Egész Ft bruttó; csak mode=fixed_gross + enabled esetén.';
