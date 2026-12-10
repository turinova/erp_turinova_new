-- Ingyenes plan: Beszállítók oldal + 6 komplett placeholder beszállító.

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key = '/beszallitok'
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, '/beszallitok'
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, '/beszallitok', true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

-- Seed helper: egy beszállító + gyerekek (idempotens név szerint)
create or replace function public._seed_ingyenes_supplier(
  p_tenant_id uuid,
  p_name text,
  p_email text,
  p_phone text,
  p_website text,
  p_tax text,
  p_eu_vat text,
  p_reg text,
  p_iban text,
  p_bic text,
  p_holder text,
  p_notes text,
  p_color text,
  p_currency text,
  p_terms int,
  p_intro text,
  p_tax_id uuid,
  p_pm_id uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select id into v_id
  from public.suppliers
  where tenant_id = p_tenant_id
    and deleted_at is null
    and lower(name) = lower(p_name)
  limit 1;

  if v_id is not null then
    return v_id;
  end if;

  insert into public.suppliers (
    tenant_id, name, email, phone, website,
    tax_number, eu_vat_number, company_reg_number,
    iban, bic, account_holder, notes, color,
    email_po_intro_html, status, price_watch,
    default_currency, default_tax_rate_id, default_payment_method_id,
    default_payment_terms_days
  ) values (
    p_tenant_id, p_name, p_email, p_phone, p_website,
    p_tax, p_eu_vat, p_reg,
    p_iban, p_bic, p_holder, p_notes, p_color,
    p_intro, 'active', false,
    p_currency, p_tax_id, p_pm_id,
    p_terms
  )
  returning id into v_id;

  return v_id;
end;
$$;

do $$
declare
  r record;
  v_tax uuid;
  v_pm uuid;
  v_sid uuid;
begin
  for r in
    select t.id as tenant_id
    from public.tenants t
    join public.product_plans p on p.id = t.plan_id
    where p.key = 'ingyenes'
  loop
    select tr.id into v_tax
    from public.tax_rates tr
    where tr.tenant_id = r.tenant_id
      and tr.deleted_at is null
      and tr.rate_percent = 27
    order by tr.is_default desc
    limit 1;

    select pm.id into v_pm
    from public.payment_methods pm
    where pm.tenant_id = r.tenant_id
      and pm.deleted_at is null
      and pm.kind = 'transfer'
    limit 1;

    if v_tax is null then
      continue;
    end if;

    -- 1 Cölöp & Csavar
    v_sid := public._seed_ingyenes_supplier(
      r.tenant_id,
      'Cölöp & Csavar Nagyker Kft.',
      'rendeles@colopcsavar.example', '+36 76 555 0101', 'https://colopcsavar.example',
      '24111222-2-03', 'HU24111222', '03-09-555111',
      'HU42 1177 3016 1111 1018 0000 0001', 'OTPVHUHB', 'Cölöp & Csavar Nagyker Kft.',
      'Barkács nagyker — másnapi Kecskemét környéki fuvar.', 'amber', 'HUF', 8,
      '<p>Kedves Cölöp & Csavar csapat!</p><p>Kérjük az alábbi tételeket a következő szállítással.</p>',
      v_tax, v_pm
    );
    if not exists (select 1 from public.supplier_addresses where supplier_id = v_sid) then
      insert into public.supplier_addresses (
        tenant_id, supplier_id, label, address_type, country, postal_code, city, street, house_number, is_default
      ) values
        (r.tenant_id, v_sid, 'Számlázási', 'billing', 'HU', '6000', 'Kecskemét', 'Ipari park', '4.', true),
        (r.tenant_id, v_sid, 'Telep', 'shipping', 'HU', '6000', 'Kecskemét', 'Rakodó út', '2.', false);
      insert into public.supplier_contacts (
        tenant_id, supplier_id, name, email, phone, is_primary, note
      ) values
        (r.tenant_id, v_sid, 'Nagy Réka', 'reka@colopcsavar.example', '+36 30 555 0101', true, 'Rendelésfelvétel');
      insert into public.supplier_order_channels (
        tenant_id, supplier_id, channel_type, name, url_template, description, is_default
      ) values
        (r.tenant_id, v_sid, 'email', 'Rendelés e-mail', null, 'rendeles@colopcsavar.example', true),
        (r.tenant_id, v_sid, 'phone', 'Diszpécser', null, '+36 76 555 0101', false);
    end if;

    -- 2 Polcpartnerek
    v_sid := public._seed_ingyenes_supplier(
      r.tenant_id,
      'Polcpartnerek Zrt.',
      'vasarlas@polcpartnerek.example', '+36 1 555 0202', 'https://polcpartnerek.example',
      '13222333-2-41', 'HU13222333', '01-10-666222',
      'HU31 1030 0002 2222 0000 0000 0002', 'MKKBHUHB', 'Polcpartnerek Zrt.',
      'Polc- és bútoralkatrész — hétfői gyűjtőfuvar.', 'teal', 'HUF', 15,
      '<p>Kedves Polcpartnerek!</p><p>Kérjük az alábbi rendelés visszaigazolását.</p>',
      v_tax, v_pm
    );
    if not exists (select 1 from public.supplier_addresses where supplier_id = v_sid) then
      insert into public.supplier_addresses (
        tenant_id, supplier_id, label, address_type, country, postal_code, city, street, house_number, is_default
      ) values
        (r.tenant_id, v_sid, 'Székhely', 'billing', 'HU', '1103', 'Budapest', 'Gyömrői út', '128.', true);
      insert into public.supplier_contacts (
        tenant_id, supplier_id, name, email, phone, is_primary, note
      ) values
        (r.tenant_id, v_sid, 'Kiss Márton', 'marton@polcpartnerek.example', '+36 20 555 0202', true, 'Key account');
      insert into public.supplier_order_channels (
        tenant_id, supplier_id, channel_type, name, url_template, description, is_default
      ) values
        (r.tenant_id, v_sid, 'email', null, null, null, true),
        (r.tenant_id, v_sid, 'internet', 'B2B webshop', 'https://polcpartnerek.example/b2b?sku={sku}', 'Bejelentkezés után', false);
    end if;

    -- 3 Alföldi Dobozdémon
    v_sid := public._seed_ingyenes_supplier(
      r.tenant_id,
      'Alföldi Dobozdémon Bt.',
      'hello@alfoldidoboz.example', '+36 62 555 0303', 'https://alfoldidoboz.example',
      '25333444-1-06', 'HU25333444', '06-06-777333',
      'HU91 1177 3400 3333 0000 0000 0003', 'OTPVHUHB', 'Alföldi Dobozdémon Bt.',
      'Csomagolóanyag — készpénzes átvétel is OK.', 'orange', 'HUF', 0,
      '<p>Szia Dobozdémon!</p><p>Kérjük ezeket a dobozokat / tekercseket.</p>',
      v_tax, v_pm
    );
    if not exists (select 1 from public.supplier_addresses where supplier_id = v_sid) then
      insert into public.supplier_addresses (
        tenant_id, supplier_id, label, address_type, country, postal_code, city, street, house_number, is_default
      ) values
        (r.tenant_id, v_sid, 'Telephely', 'billing', 'HU', '6724', 'Szeged', 'Kossuth Lajos sgt.', '55.', true);
      insert into public.supplier_contacts (
        tenant_id, supplier_id, name, email, phone, is_primary, note
      ) values
        (r.tenant_id, v_sid, 'Szabó Luca', 'luca@alfoldidoboz.example', '+36 70 555 0303', true, null);
      insert into public.supplier_order_channels (
        tenant_id, supplier_id, channel_type, name, url_template, description, is_default
      ) values
        (r.tenant_id, v_sid, 'email', null, null, null, true),
        (r.tenant_id, v_sid, 'in_person', 'Átvétel a telepen', null, 'H–P 8–16', false);
    end if;

    -- 4 Meterland
    v_sid := public._seed_ingyenes_supplier(
      r.tenant_id,
      'Meterland Liefer GmbH',
      'orders@meterland.example', '+43 1 555 0404', 'https://meterland.example',
      null, 'ATU12345678', 'FN 123456 a',
      'AT61 1904 3002 3457 3201', 'BKAUATWW', 'Meterland Liefer GmbH',
      'Osztrák méteráru — EUR, 30 napos átutalás.', 'blue', 'EUR', 30,
      '<p>Guten Tag Meterland,</p><p>bitte liefern Sie die folgenden Positionen.</p>',
      v_tax, v_pm
    );
    if not exists (select 1 from public.supplier_addresses where supplier_id = v_sid) then
      insert into public.supplier_addresses (
        tenant_id, supplier_id, label, address_type, country, postal_code, city, street, house_number, is_default
      ) values
        (r.tenant_id, v_sid, 'Rechnung', 'billing', 'AT', '1030', 'Wien', 'Erdbergstraße', '90', true),
        (r.tenant_id, v_sid, 'Lager', 'shipping', 'AT', '1230', 'Wien', 'Liesingtalstraße', '12', false);
      insert into public.supplier_contacts (
        tenant_id, supplier_id, name, email, phone, is_primary, note
      ) values
        (r.tenant_id, v_sid, 'Anna Huber', 'anna.huber@meterland.example', '+43 664 555 0404', true, 'Export HU');
      insert into public.supplier_order_channels (
        tenant_id, supplier_id, channel_type, name, url_template, description, is_default
      ) values
        (r.tenant_id, v_sid, 'email', 'Export desk', null, null, true);
    end if;

    -- 5 Tablakrol
    v_sid := public._seed_ingyenes_supplier(
      r.tenant_id,
      'Tablakrol Sp. z o.o.',
      'zamowienia@tablakrol.example', '+48 12 555 0505', 'https://tablakrol.example',
      null, 'PL5250000001', 'KRS 0000555000',
      'PL61 1090 1014 0000 0712 1981 2874', 'WBKPPLPP', 'Tablakrol Sp. z o.o.',
      'Lengyel tábla / panel — EUR, 21 nap.', 'violet', 'EUR', 21,
      '<p>Dzień dobry Tablakrol,</p><p>prosimy o realizację poniższego zamówienia.</p>',
      v_tax, v_pm
    );
    if not exists (select 1 from public.supplier_addresses where supplier_id = v_sid) then
      insert into public.supplier_addresses (
        tenant_id, supplier_id, label, address_type, country, postal_code, city, street, house_number, is_default
      ) values
        (r.tenant_id, v_sid, 'Biuro', 'billing', 'PL', '30-001', 'Kraków', 'ul. Długa', '15', true);
      insert into public.supplier_contacts (
        tenant_id, supplier_id, name, email, phone, is_primary, note
      ) values
        (r.tenant_id, v_sid, 'Piotr Nowak', 'piotr@tablakrol.example', '+48 600 555 0505', true, 'B2B HU');
      insert into public.supplier_order_channels (
        tenant_id, supplier_id, channel_type, name, url_template, description, is_default
      ) values
        (r.tenant_id, v_sid, 'email', null, null, null, true),
        (r.tenant_id, v_sid, 'internet', 'Panel shop', 'https://tablakrol.example/shop?q={sku}', null, false);
    end if;

    -- 6 Boxdemon
    v_sid := public._seed_ingyenes_supplier(
      r.tenant_id,
      'Boxdemon Supplies Ltd.',
      'procurement@boxdemon.example', '+44 20 7946 0606', 'https://boxdemon.example',
      null, 'GB123456789', '12345678',
      'GB29 NWBK 6016 1331 9268 19', 'NWBKGB2L', 'Boxdemon Supplies Ltd.',
      'UK csomagolás-nagyker — EUR számlázás, EU raktár BE.', 'rose', 'EUR', 30,
      '<p>Hello Boxdemon,</p><p>Please fulfil the purchase order below.</p>',
      v_tax, v_pm
    );
    if not exists (select 1 from public.supplier_addresses where supplier_id = v_sid) then
      insert into public.supplier_addresses (
        tenant_id, supplier_id, label, address_type, country, postal_code, city, street, house_number, is_default
      ) values
        (r.tenant_id, v_sid, 'Registered office', 'billing', 'GB', 'EC2A 4BX', 'London', 'Scrutton Street', '14', true),
        (r.tenant_id, v_sid, 'EU warehouse', 'shipping', 'BE', '2000', 'Antwerpen', 'Havenlaan', '86', false);
      insert into public.supplier_contacts (
        tenant_id, supplier_id, name, email, phone, is_primary, note
      ) values
        (r.tenant_id, v_sid, 'James Reed', 'james.reed@boxdemon.example', '+44 7700 555606', true, 'EU sales');
      insert into public.supplier_order_channels (
        tenant_id, supplier_id, channel_type, name, url_template, description, is_default
      ) values
        (r.tenant_id, v_sid, 'email', 'Procurement', null, null, true),
        (r.tenant_id, v_sid, 'phone', 'UK desk', null, '+44 20 7946 0606', false);
    end if;
  end loop;
end $$;

drop function if exists public._seed_ingyenes_supplier(
  uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, int, text, uuid, uuid
);

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: kezdőlap, cég, user, törzs + beszállítók.',
  updated_at = now()
where key = 'ingyenes';
