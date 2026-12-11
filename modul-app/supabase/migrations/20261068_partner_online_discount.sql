-- Online partner kedvezmény (tenant_partner_settings).
-- Portal Opti ajánlatokon automatikus quote_fees credit sor.

alter table public.tenant_partner_settings
  add column if not exists online_discount_enabled boolean not null default false,
  add column if not exists online_discount_mode text not null default 'percent',
  add column if not exists online_discount_percent numeric(5, 2),
  add column if not exists online_discount_fixed_gross integer;

alter table public.tenant_partner_settings
  drop constraint if exists tenant_partner_settings_online_discount_mode_check;
alter table public.tenant_partner_settings
  add constraint tenant_partner_settings_online_discount_mode_check
  check (online_discount_mode in ('percent', 'fixed_gross'));

alter table public.tenant_partner_settings
  drop constraint if exists tenant_partner_settings_online_discount_percent_check;
alter table public.tenant_partner_settings
  add constraint tenant_partner_settings_online_discount_percent_check
  check (
    online_discount_percent is null
    or (
      online_discount_percent >= 0.01
      and online_discount_percent <= 50
    )
  );

alter table public.tenant_partner_settings
  drop constraint if exists tenant_partner_settings_online_discount_fixed_check;
alter table public.tenant_partner_settings
  add constraint tenant_partner_settings_online_discount_fixed_check
  check (
    online_discount_fixed_gross is null
    or online_discount_fixed_gross >= 1
  );

alter table public.tenant_partner_settings
  drop constraint if exists tenant_partner_settings_online_discount_values_check;
alter table public.tenant_partner_settings
  add constraint tenant_partner_settings_online_discount_values_check
  check (
    (
      online_discount_enabled = false
      and online_discount_percent is null
      and online_discount_fixed_gross is null
    )
    or (
      online_discount_enabled = true
      and online_discount_mode = 'percent'
      and online_discount_percent is not null
      and online_discount_fixed_gross is null
    )
    or (
      online_discount_enabled = true
      and online_discount_mode = 'fixed_gross'
      and online_discount_fixed_gross is not null
      and online_discount_percent is null
    )
  );

comment on column public.tenant_partner_settings.online_discount_enabled is
  'Ha true: portal Opti mentéskor automatikus „Online kedvezmény” credit sor.';
comment on column public.tenant_partner_settings.online_discount_mode is
  'percent = %-os, fixed_gross = fix Ft bruttó kedvezmény.';
comment on column public.tenant_partner_settings.online_discount_percent is
  '0.01–50; csak mode=percent + enabled esetén.';
comment on column public.tenant_partner_settings.online_discount_fixed_gross is
  'Egész Ft bruttó; csak mode=fixed_gross + enabled esetén.';
