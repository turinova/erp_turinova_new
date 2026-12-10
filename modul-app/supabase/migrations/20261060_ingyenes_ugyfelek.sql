-- Ingyenes plan: Ügyfelek oldal + 6 placeholder ügyfél (SMS / review consent off).

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key = '/ugyfelek'
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, '/ugyfelek'
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, '/ugyfelek', true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

create or replace function public._seed_ingyenes_customer(
  p_tenant_id uuid,
  p_name text,
  p_email text,
  p_mobile text,
  p_billing_name text,
  p_city text,
  p_zip text,
  p_street text,
  p_house text,
  p_tax text,
  p_reg text,
  p_favorite boolean
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select id into v_id
  from public.customers
  where tenant_id = p_tenant_id
    and deleted_at is null
    and lower(name) = lower(p_name)
  limit 1;

  if v_id is not null then
    return v_id;
  end if;

  insert into public.customers (
    tenant_id, name, email, mobile,
    sms_notification, review_sms_consent, review_sms_consent_at, is_favorite,
    billing_name, billing_country, billing_city, billing_postal_code,
    billing_street, billing_house_number, billing_tax_number, billing_company_reg_number
  ) values (
    p_tenant_id, p_name, p_email, p_mobile,
    false, false, null, p_favorite,
    p_billing_name, 'Magyarország', p_city, p_zip,
    p_street, p_house, p_tax, p_reg
  )
  returning id into v_id;

  return v_id;
end;
$$;

do $$
declare
  r record;
begin
  for r in
    select t.id as tenant_id
    from public.tenants t
    join public.product_plans p on p.id = t.plan_id
    where p.key = 'ingyenes'
  loop
    perform public._seed_ingyenes_customer(
      r.tenant_id, 'Kovács Éva', 'eva.kovacs@example.hu', '+36 30 555 1001',
      'Kovács Éva', 'Kecskemét', '6000', 'Szabadság tér', '3.',
      null, null, true
    );
    perform public._seed_ingyenes_customer(
      r.tenant_id, 'Asztalos Műhely Bt.', 'info@asztalosmuhely.example', '+36 20 555 1002',
      'Asztalos Műhely Bt.', 'Budapest', '1117', 'Budafoki út', '12.',
      '12345678-2-43', '01-06-555111', false
    );
    perform public._seed_ingyenes_customer(
      r.tenant_id, 'Nagy Péter', 'nagy.peter@example.hu', '+36 70 555 1003',
      'Nagy Péter', 'Szeged', '6720', 'Kárász utca', '5.',
      null, null, false
    );
    perform public._seed_ingyenes_customer(
      r.tenant_id, 'Bútorvarázs Kft.', 'rendeles@butorvarazs.example', '+36 30 555 1004',
      'Bútorvarázs Kft.', 'Debrecen', '4025', 'Piac utca', '18.',
      '24111222-2-09', '09-09-555222', true
    );
    perform public._seed_ingyenes_customer(
      r.tenant_id, 'Szabó Kata', 'kata.szabo@example.hu', '+36 20 555 1005',
      'Szabó Kata', 'Kecskemét', '6000', 'Forrás utca', '8.',
      null, null, false
    );
    perform public._seed_ingyenes_customer(
      r.tenant_id, 'Fiókkirály Bt.', 'hello@fiokkiraly.example', '+36 70 555 1006',
      'Fiókkirály Bt.', 'Győr', '9021', 'Baross Gábor út', '21.',
      '13579135-1-08', '08-06-555333', false
    );
  end loop;
end $$;

drop function if exists public._seed_ingyenes_customer(
  uuid, text, text, text, text, text, text, text, text, text, text, boolean
);

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: kezdőlap, cég, user, törzs, beszállítók, termékek, média, ügyfelek.',
  updated_at = now()
where key = 'ingyenes';
