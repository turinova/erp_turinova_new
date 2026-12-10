-- Ingyenes plan: Termékek oldal + 12 komplett placeholder termék (+ beszállító link).
-- Képek: SQL-ben app-relatív /images/free-seed/*; regisztráció TS feltölti tenant-media + media_files.

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key = '/torzsadatok/alapanyagok/termekek'
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, '/torzsadatok/alapanyagok/termekek'
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, '/torzsadatok/alapanyagok/termekek', true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

create or replace function public._seed_ingyenes_accessory(
  p_tenant_id uuid,
  p_sku text,
  p_name text,
  p_barcode text,
  p_barcode_internal text,
  p_mfr_name text,
  p_supplier_name text,
  p_unit_short text,
  p_tax_id uuid,
  p_price_net numeric,
  p_price_gross numeric,
  p_purchase numeric,
  p_margin numeric,
  p_image_url text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_mfr uuid;
  v_unit uuid;
  v_sup uuid;
begin
  select id into v_id
  from public.accessories
  where tenant_id = p_tenant_id
    and deleted_at is null
    and sku = p_sku
  limit 1;

  if v_id is not null then
    return v_id;
  end if;

  select id into v_mfr
  from public.manufacturers
  where tenant_id = p_tenant_id
    and deleted_at is null
    and lower(name) = lower(p_mfr_name)
  limit 1;

  select id into v_unit
  from public.units
  where tenant_id = p_tenant_id
    and deleted_at is null
    and lower(shortform) = lower(p_unit_short)
  limit 1;

  select id into v_sup
  from public.suppliers
  where tenant_id = p_tenant_id
    and deleted_at is null
    and lower(name) = lower(p_supplier_name)
  limit 1;

  if v_mfr is null or v_unit is null or v_sup is null or p_tax_id is null then
    return null;
  end if;

  insert into public.accessories (
    tenant_id, manufacturer_id, tax_rate_id, unit_id,
    name, sku, barcode, barcode_internal,
    price_net, price_gross, purchase_price_net, margin_factor,
    image_url, active, sellable_pos
  ) values (
    p_tenant_id, v_mfr, p_tax_id, v_unit,
    p_name, p_sku, p_barcode, p_barcode_internal,
    p_price_net, p_price_gross, p_purchase, p_margin,
    p_image_url, true, true
  )
  returning id into v_id;

  insert into public.accessory_suppliers (
    tenant_id, accessory_id, supplier_id, is_primary, sort_order
  ) values (
    p_tenant_id, v_id, v_sup, true, 0
  )
  on conflict (accessory_id, supplier_id) do nothing;

  return v_id;
end;
$$;

do $$
declare
  r record;
  v_tax uuid;
begin
  for r in
    select t.id as tenant_id
    from public.tenants t
    join public.product_plans p on p.id = t.plan_id
    where p.key = 'ingyenes'
  loop
    select id into v_tax
    from public.tax_rates
    where tenant_id = r.tenant_id
      and deleted_at is null
      and rate_percent = 27
    order by is_default desc nulls last
    limit 1;

    if v_tax is null then
      continue;
    end if;

    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'VZ-LED-01', 'Varázspálca LED fogantyú',
      '5999888120014', '2000000010014',
      'Varázsgyár', 'Cölöp & Csavar Nagyker Kft.', 'db', v_tax,
      4500, 5715, 3000, 1.5, '/images/free-seed/vz-led-01.jpg'
    );
    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'ZS-POLC-02', 'Zseblámpa polc-lámpa',
      '5999888120021', '2000000010021',
      'Polcmester', 'Cölöp & Csavar Nagyker Kft.', 'db', v_tax,
      5400, 6858, 4500, 1.2, '/images/free-seed/zs-polc-02.jpg'
    );
    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'HT-30-03', 'Hulladéktároló 30L (varázs)',
      '5999888120038', '2000000010038',
      'Dobozdémon', 'Boxdemon Supplies Ltd.', 'db', v_tax,
      15000, 19050, 12500, 1.2, '/images/free-seed/ht-30-03.jpg'
    );
    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'CS-HEX-04', 'Csavarkirály hex készlet',
      '5999888120045', '2000000010045',
      'Csavarkirály', 'Cölöp & Csavar Nagyker Kft.', 'csom', v_tax,
      2200, 2794, 1600, 1.375, '/images/free-seed/cs-hex-04.jpg'
    );
    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'MO-MER-05', 'Méterország mérőszalag 5m',
      '5999888120052', '2000000010052',
      'Méterország', 'Meterland Liefer GmbH', 'db', v_tax,
      1890, 2400, 1350, 1.4, '/images/free-seed/mo-mer-05.jpg'
    );
    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'TK-EL-06', 'Táblakirály élfólia mintacsomag',
      '5999888120069', '2000000010069',
      'Táblakirály', 'Tablakrol Sp. z o.o.', 'csom', v_tax,
      3200, 4064, 2400, 1.333, '/images/free-seed/tk-el-06.jpg'
    );
    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'SZ-GOMB-07', 'Szögdragon gombfejű szög',
      '5999888120076', '2000000010076',
      'Szögdragon', 'Cölöp & Csavar Nagyker Kft.', 'dob', v_tax,
      980, 1245, 720, 1.36, '/images/free-seed/sz-gomb-07.jpg'
    );
    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'PM-LK-08', 'Polcmester L-konzol pár',
      '5999888120083', '2000000010083',
      'Polcmester', 'Polcpartnerek Zrt.', 'pár', v_tax,
      1450, 1842, 1050, 1.38, '/images/free-seed/pm-lk-08.jpg'
    );
    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'VZ-PANT-09', 'Varázsgyár soft-close pánt',
      '5999888120090', '2000000010090',
      'Varázsgyár', 'Polcpartnerek Zrt.', 'garn', v_tax,
      6800, 8636, 5200, 1.308, '/images/free-seed/vz-pant-09.jpg'
    );
    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'DD-SIN-10', 'Dobozdémon fióksín 450',
      '5999888120106', '2000000010106',
      'Dobozdémon', 'Alföldi Dobozdémon Bt.', 'pár', v_tax,
      4100, 5207, 3100, 1.323, '/images/free-seed/dd-sin-10.jpg'
    );
    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'CS-M4-11', 'Csavarkirály bútorcsavar M4',
      '5999888120113', '2000000010113',
      'Csavarkirály', 'Cölöp & Csavar Nagyker Kft.', 'csom', v_tax,
      650, 826, 480, 1.35, '/images/free-seed/cs-m4-11.jpg'
    );
    perform public._seed_ingyenes_accessory(
      r.tenant_id, 'MO-DER-12', 'Méterország derékszög alumínium',
      '5999888120120', '2000000010120',
      'Méterország', 'Meterland Liefer GmbH', 'db', v_tax,
      2750, 3493, 2000, 1.375, '/images/free-seed/mo-der-12.jpg'
    );
  end loop;
end $$;

drop function if exists public._seed_ingyenes_accessory(
  uuid, text, text, text, text, text, text, text, uuid,
  numeric, numeric, numeric, numeric, text
);

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: kezdőlap, cég, user, törzs, beszállítók, termékek.',
  updated_at = now()
where key = 'ingyenes';
