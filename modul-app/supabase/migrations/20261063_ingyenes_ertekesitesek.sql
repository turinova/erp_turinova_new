-- Ingyenes: Értékesítések (+ árajánlatok parent prefix).
-- NEM része: műszakok, napi zárás, számlázás, készlet oldalak.
-- Demo: fulfilled+paid eladások + draft/sent/accepted árajánlat a free seed SKU/ügyfelekből.

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key = '/ertekesitesek'
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, '/ertekesitesek'
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, '/ertekesitesek', true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

-- ---------------------------------------------------------------------------
-- Demo seed helper: egy termék-sor bruttó → net/áfa (27%)
-- ---------------------------------------------------------------------------
create or replace function public._free_seed_vat_split(p_gross numeric)
returns table (total_net int, total_vat int, total_gross int)
language sql
immutable
as $$
  select
    round(p_gross / 1.27)::int as total_net,
    (round(p_gross)::int - round(p_gross / 1.27)::int) as total_vat,
    round(p_gross)::int as total_gross;
$$;

do $$
declare
  r record;
  v_wh uuid;
  v_cash uuid;
  v_card uuid;
  v_pm uuid;
  v_pm_name text;
  v_sale_cnt int;
  v_quote_cnt int;
  v_sale_id uuid;
  v_quote_id uuid;

  v_cust uuid;
  v_cust_name text;
  v_email text;
  v_mobile text;
  v_b_name text;
  v_b_country text;
  v_b_city text;
  v_b_zip text;
  v_b_street text;
  v_b_house text;
  v_b_tax text;

  v_a1 uuid; v_a1n text; v_a1s text; v_a1u text; v_a1g int;
  v_a2 uuid; v_a2n text; v_a2s text; v_a2u text; v_a2g int;

  v_l1n int; v_l1v int; v_l1g int;
  v_l2n int; v_l2v int; v_l2g int;
  v_tn int; v_tv int; v_tg int;
  v_at timestamptz;
begin
  for r in
    select t.id as tenant_id
    from public.tenants t
    join public.product_plans p on p.id = t.plan_id
    where p.key = 'ingyenes'
  loop
    select count(*)::int into v_sale_cnt
    from public.sales_orders
    where tenant_id = r.tenant_id
      and deleted_at is null
      and sale_number like 'E-SEED-%';

    select count(*)::int into v_quote_cnt
    from public.sales_quotes
    where tenant_id = r.tenant_id
      and deleted_at is null
      and quote_number like 'A-SEED-%';

    if v_sale_cnt > 0 or v_quote_cnt > 0 then
      continue;
    end if;

    select id into v_wh
    from public.warehouses
    where tenant_id = r.tenant_id
      and deleted_at is null
      and is_active
    order by is_default desc, name
    limit 1;

    if v_wh is null then
      continue;
    end if;

    select id into v_cash
    from public.payment_methods
    where tenant_id = r.tenant_id and deleted_at is null and kind = 'cash'
    limit 1;

    select id into v_card
    from public.payment_methods
    where tenant_id = r.tenant_id and deleted_at is null and kind = 'card'
    limit 1;

    if v_cash is null then
      continue;
    end if;

    ------------------------------------------------------------------
    -- 1) POS · VZ-LED-01 · Kovács Éva · KP · 2 napja
    ------------------------------------------------------------------
    select c.id, c.name into v_cust, v_cust_name
    from public.customers c
    where c.tenant_id = r.tenant_id and c.deleted_at is null and c.name = 'Kovács Éva'
    limit 1;

    select a.id, a.name, a.sku, coalesce(u.shortform, 'db'), a.price_gross::int
    into v_a1, v_a1n, v_a1s, v_a1u, v_a1g
    from public.accessories a
    left join public.units u on u.id = a.unit_id
    where a.tenant_id = r.tenant_id and a.deleted_at is null and a.sku = 'VZ-LED-01'
    limit 1;

    if v_a1 is not null and v_cust is not null then
      select total_net, total_vat, total_gross into v_tn, v_tv, v_tg from public._free_seed_vat_split(v_a1g);
      v_at := now() - interval '2 days';

      insert into public.sales_orders (
        tenant_id, warehouse_id, customer_id, sale_number, channel,
        status, payment_status, customer_name_snapshot,
        subtotal_net, total_vat, total_gross,
        fulfilled_at, created_at, updated_at, external_ref
      ) values (
        r.tenant_id, v_wh, v_cust, 'E-SEED-001', 'pos',
        'fulfilled', 'paid', v_cust_name,
        v_tn, v_tv, v_tg, v_at, v_at, v_at, 'free-seed:sale:1'
      ) returning id into v_sale_id;

      insert into public.sales_order_items (
        tenant_id, sales_order_id, item_kind, accessory_id,
        name_snapshot, sku_snapshot, unit_shortform, quantity,
        unit_price_net, unit_price_gross, tax_rate_percent,
        total_net, total_vat, total_gross, sort_order
      ) values (
        r.tenant_id, v_sale_id, 'product', v_a1,
        v_a1n, v_a1s, v_a1u, 1,
        round(v_a1g / 1.27)::int, v_a1g, 27,
        v_tn, v_tv, v_tg, 0
      );

      insert into public.sales_payments (
        tenant_id, sales_order_id, payment_method_id,
        payment_method_name, amount, status, paid_at
      ) values (
        r.tenant_id, v_sale_id, v_cash, 'Készpénz', v_tg, 'completed', v_at
      );
    end if;

    ------------------------------------------------------------------
    -- 2) POS · ZS-POLC-02 + CS-M4-11×2 · vendég · kártya · tegnap
    ------------------------------------------------------------------
    select a.id, a.name, a.sku, coalesce(u.shortform, 'db'), a.price_gross::int
    into v_a1, v_a1n, v_a1s, v_a1u, v_a1g
    from public.accessories a
    left join public.units u on u.id = a.unit_id
    where a.tenant_id = r.tenant_id and a.deleted_at is null and a.sku = 'ZS-POLC-02'
    limit 1;

    select a.id, a.name, a.sku, coalesce(u.shortform, 'db'), a.price_gross::int
    into v_a2, v_a2n, v_a2s, v_a2u, v_a2g
    from public.accessories a
    left join public.units u on u.id = a.unit_id
    where a.tenant_id = r.tenant_id and a.deleted_at is null and a.sku = 'CS-M4-11'
    limit 1;

    if v_a1 is not null and v_a2 is not null then
      select total_net, total_vat, total_gross into v_l1n, v_l1v, v_l1g from public._free_seed_vat_split(v_a1g);
      select total_net, total_vat, total_gross into v_l2n, v_l2v, v_l2g from public._free_seed_vat_split(v_a2g * 2);
      v_tn := v_l1n + v_l2n;
      v_tv := v_l1v + v_l2v;
      v_tg := v_l1g + v_l2g;
      v_at := now() - interval '1 day';
      v_pm := coalesce(v_card, v_cash);
      v_pm_name := case when v_card is not null then 'Bankkártya' else 'Készpénz' end;

      insert into public.sales_orders (
        tenant_id, warehouse_id, customer_id, sale_number, channel,
        status, payment_status, customer_name_snapshot,
        subtotal_net, total_vat, total_gross,
        fulfilled_at, created_at, updated_at, external_ref
      ) values (
        r.tenant_id, v_wh, null, 'E-SEED-002', 'pos',
        'fulfilled', 'paid', null,
        v_tn, v_tv, v_tg, v_at, v_at, v_at, 'free-seed:sale:2'
      ) returning id into v_sale_id;

      insert into public.sales_order_items (
        tenant_id, sales_order_id, item_kind, accessory_id,
        name_snapshot, sku_snapshot, unit_shortform, quantity,
        unit_price_net, unit_price_gross, tax_rate_percent,
        total_net, total_vat, total_gross, sort_order
      ) values
      (
        r.tenant_id, v_sale_id, 'product', v_a1,
        v_a1n, v_a1s, v_a1u, 1,
        round(v_a1g / 1.27)::int, v_a1g, 27, v_l1n, v_l1v, v_l1g, 0
      ),
      (
        r.tenant_id, v_sale_id, 'product', v_a2,
        v_a2n, v_a2s, v_a2u, 2,
        round(v_a2g / 1.27)::int, v_a2g, 27, v_l2n, v_l2v, v_l2g, 1
      );

      insert into public.sales_payments (
        tenant_id, sales_order_id, payment_method_id,
        payment_method_name, amount, status, paid_at
      ) values (
        r.tenant_id, v_sale_id, v_pm, v_pm_name, v_tg, 'completed', v_at
      );
    end if;

    ------------------------------------------------------------------
    -- 3) POS · MO-MER-05 · Nagy Péter · KP · ma
    ------------------------------------------------------------------
    select c.id, c.name into v_cust, v_cust_name
    from public.customers c
    where c.tenant_id = r.tenant_id and c.deleted_at is null and c.name = 'Nagy Péter'
    limit 1;

    select a.id, a.name, a.sku, coalesce(u.shortform, 'db'), a.price_gross::int
    into v_a1, v_a1n, v_a1s, v_a1u, v_a1g
    from public.accessories a
    left join public.units u on u.id = a.unit_id
    where a.tenant_id = r.tenant_id and a.deleted_at is null and a.sku = 'MO-MER-05'
    limit 1;

    if v_a1 is not null and v_cust is not null then
      select total_net, total_vat, total_gross into v_tn, v_tv, v_tg from public._free_seed_vat_split(v_a1g);
      v_at := now();

      insert into public.sales_orders (
        tenant_id, warehouse_id, customer_id, sale_number, channel,
        status, payment_status, customer_name_snapshot,
        subtotal_net, total_vat, total_gross,
        fulfilled_at, created_at, updated_at, external_ref
      ) values (
        r.tenant_id, v_wh, v_cust, 'E-SEED-003', 'pos',
        'fulfilled', 'paid', v_cust_name,
        v_tn, v_tv, v_tg, v_at, v_at, v_at, 'free-seed:sale:3'
      ) returning id into v_sale_id;

      insert into public.sales_order_items (
        tenant_id, sales_order_id, item_kind, accessory_id,
        name_snapshot, sku_snapshot, unit_shortform, quantity,
        unit_price_net, unit_price_gross, tax_rate_percent,
        total_net, total_vat, total_gross, sort_order
      ) values (
        r.tenant_id, v_sale_id, 'product', v_a1,
        v_a1n, v_a1s, v_a1u, 1,
        round(v_a1g / 1.27)::int, v_a1g, 27, v_tn, v_tv, v_tg, 0
      );

      insert into public.sales_payments (
        tenant_id, sales_order_id, payment_method_id,
        payment_method_name, amount, status, paid_at
      ) values (
        r.tenant_id, v_sale_id, v_cash, 'Készpénz', v_tg, 'completed', v_at
      );
    end if;

    ------------------------------------------------------------------
    -- 4) Manual · CS-HEX-04 + HT-30-03 · Asztalos · KP · 5 napja
    ------------------------------------------------------------------
    select c.id, c.name into v_cust, v_cust_name
    from public.customers c
    where c.tenant_id = r.tenant_id and c.deleted_at is null and c.name = 'Asztalos Műhely Bt.'
    limit 1;

    select a.id, a.name, a.sku, coalesce(u.shortform, 'db'), a.price_gross::int
    into v_a1, v_a1n, v_a1s, v_a1u, v_a1g
    from public.accessories a
    left join public.units u on u.id = a.unit_id
    where a.tenant_id = r.tenant_id and a.deleted_at is null and a.sku = 'CS-HEX-04'
    limit 1;

    select a.id, a.name, a.sku, coalesce(u.shortform, 'db'), a.price_gross::int
    into v_a2, v_a2n, v_a2s, v_a2u, v_a2g
    from public.accessories a
    left join public.units u on u.id = a.unit_id
    where a.tenant_id = r.tenant_id and a.deleted_at is null and a.sku = 'HT-30-03'
    limit 1;

    if v_a1 is not null and v_a2 is not null and v_cust is not null then
      select total_net, total_vat, total_gross into v_l1n, v_l1v, v_l1g from public._free_seed_vat_split(v_a1g);
      select total_net, total_vat, total_gross into v_l2n, v_l2v, v_l2g from public._free_seed_vat_split(v_a2g);
      v_tn := v_l1n + v_l2n;
      v_tv := v_l1v + v_l2v;
      v_tg := v_l1g + v_l2g;
      v_at := now() - interval '5 days';

      insert into public.sales_orders (
        tenant_id, warehouse_id, customer_id, sale_number, channel,
        status, payment_status, customer_name_snapshot,
        subtotal_net, total_vat, total_gross,
        fulfilled_at, created_at, updated_at, external_ref
      ) values (
        r.tenant_id, v_wh, v_cust, 'E-SEED-004', 'manual',
        'fulfilled', 'paid', v_cust_name,
        v_tn, v_tv, v_tg, v_at, v_at, v_at, 'free-seed:sale:4'
      ) returning id into v_sale_id;

      insert into public.sales_order_items (
        tenant_id, sales_order_id, item_kind, accessory_id,
        name_snapshot, sku_snapshot, unit_shortform, quantity,
        unit_price_net, unit_price_gross, tax_rate_percent,
        total_net, total_vat, total_gross, sort_order
      ) values
      (
        r.tenant_id, v_sale_id, 'product', v_a1,
        v_a1n, v_a1s, v_a1u, 1,
        round(v_a1g / 1.27)::int, v_a1g, 27, v_l1n, v_l1v, v_l1g, 0
      ),
      (
        r.tenant_id, v_sale_id, 'product', v_a2,
        v_a2n, v_a2s, v_a2u, 1,
        round(v_a2g / 1.27)::int, v_a2g, 27, v_l2n, v_l2v, v_l2g, 1
      );

      insert into public.sales_payments (
        tenant_id, sales_order_id, payment_method_id,
        payment_method_name, amount, status, paid_at
      ) values (
        r.tenant_id, v_sale_id, v_cash, 'Készpénz', v_tg, 'completed', v_at
      );
    end if;

    ------------------------------------------------------------------
    -- 5) Manual · VZ-PANT-09 · Bútorvarázs · kártya · 3 napja
    ------------------------------------------------------------------
    select c.id, c.name into v_cust, v_cust_name
    from public.customers c
    where c.tenant_id = r.tenant_id and c.deleted_at is null and c.name = 'Bútorvarázs Kft.'
    limit 1;

    select a.id, a.name, a.sku, coalesce(u.shortform, 'db'), a.price_gross::int
    into v_a1, v_a1n, v_a1s, v_a1u, v_a1g
    from public.accessories a
    left join public.units u on u.id = a.unit_id
    where a.tenant_id = r.tenant_id and a.deleted_at is null and a.sku = 'VZ-PANT-09'
    limit 1;

    v_sale_id := null;
    if v_a1 is not null and v_cust is not null then
      select total_net, total_vat, total_gross into v_tn, v_tv, v_tg from public._free_seed_vat_split(v_a1g);
      v_at := now() - interval '3 days';
      v_pm := coalesce(v_card, v_cash);
      v_pm_name := case when v_card is not null then 'Bankkártya' else 'Készpénz' end;

      insert into public.sales_orders (
        tenant_id, warehouse_id, customer_id, sale_number, channel,
        status, payment_status, customer_name_snapshot,
        subtotal_net, total_vat, total_gross,
        fulfilled_at, created_at, updated_at, external_ref
      ) values (
        r.tenant_id, v_wh, v_cust, 'E-SEED-005', 'manual',
        'fulfilled', 'paid', v_cust_name,
        v_tn, v_tv, v_tg, v_at, v_at, v_at, 'free-seed:sale:5'
      ) returning id into v_sale_id;

      insert into public.sales_order_items (
        tenant_id, sales_order_id, item_kind, accessory_id,
        name_snapshot, sku_snapshot, unit_shortform, quantity,
        unit_price_net, unit_price_gross, tax_rate_percent,
        total_net, total_vat, total_gross, sort_order
      ) values (
        r.tenant_id, v_sale_id, 'product', v_a1,
        v_a1n, v_a1s, v_a1u, 1,
        round(v_a1g / 1.27)::int, v_a1g, 27, v_tn, v_tv, v_tg, 0
      );

      insert into public.sales_payments (
        tenant_id, sales_order_id, payment_method_id,
        payment_method_name, amount, status, paid_at
      ) values (
        r.tenant_id, v_sale_id, v_pm, v_pm_name, v_tg, 'completed', v_at
      );
    end if;

    ------------------------------------------------------------------
    -- Quote draft · TK-EL-06 + PM-LK-08 · Szabó Kata
    ------------------------------------------------------------------
    select c.id, c.name, c.email, c.mobile,
           c.billing_name, coalesce(nullif(trim(c.billing_country), ''), 'Magyarország'),
           c.billing_city, c.billing_postal_code, c.billing_street,
           c.billing_house_number, c.billing_tax_number
    into v_cust, v_cust_name, v_email, v_mobile,
         v_b_name, v_b_country, v_b_city, v_b_zip, v_b_street, v_b_house, v_b_tax
    from public.customers c
    where c.tenant_id = r.tenant_id and c.deleted_at is null and c.name = 'Szabó Kata'
    limit 1;

    select a.id, a.name, a.sku, coalesce(u.shortform, 'db'), a.price_gross::int
    into v_a1, v_a1n, v_a1s, v_a1u, v_a1g
    from public.accessories a
    left join public.units u on u.id = a.unit_id
    where a.tenant_id = r.tenant_id and a.deleted_at is null and a.sku = 'TK-EL-06'
    limit 1;

    select a.id, a.name, a.sku, coalesce(u.shortform, 'db'), a.price_gross::int
    into v_a2, v_a2n, v_a2s, v_a2u, v_a2g
    from public.accessories a
    left join public.units u on u.id = a.unit_id
    where a.tenant_id = r.tenant_id and a.deleted_at is null and a.sku = 'PM-LK-08'
    limit 1;

    if v_cust is not null and v_a1 is not null and v_a2 is not null then
      select total_net, total_vat, total_gross into v_l1n, v_l1v, v_l1g from public._free_seed_vat_split(v_a1g);
      select total_net, total_vat, total_gross into v_l2n, v_l2v, v_l2g from public._free_seed_vat_split(v_a2g);
      v_tn := v_l1n + v_l2n;
      v_tv := v_l1v + v_l2v;
      v_tg := v_l1g + v_l2g;
      v_at := now() - interval '1 day';

      insert into public.sales_quotes (
        tenant_id, warehouse_id, customer_id, quote_number, status,
        customer_name_snapshot, customer_email_snapshot, customer_mobile_snapshot,
        subtotal_net, total_vat, total_gross, valid_until, note,
        billing_name_snapshot, billing_country_snapshot, billing_city_snapshot,
        billing_postal_code_snapshot, billing_street_snapshot,
        billing_house_number_snapshot, billing_tax_number_snapshot,
        created_at, updated_at
      ) values (
        r.tenant_id, v_wh, v_cust, 'A-SEED-001', 'draft',
        v_cust_name, v_email, v_mobile,
        v_tn, v_tv, v_tg, current_date + 14, 'free-seed',
        coalesce(v_b_name, v_cust_name), v_b_country, v_b_city,
        v_b_zip, v_b_street, v_b_house, v_b_tax,
        v_at, v_at
      ) returning id into v_quote_id;

      insert into public.sales_quote_items (
        tenant_id, sales_quote_id, item_kind, accessory_id,
        name_snapshot, sku_snapshot, unit_shortform, quantity,
        unit_price_net, unit_price_gross, tax_rate_percent,
        total_net, total_vat, total_gross, sort_order
      ) values
      (
        r.tenant_id, v_quote_id, 'product', v_a1,
        v_a1n, v_a1s, v_a1u, 1,
        round(v_a1g / 1.27)::int, v_a1g, 27, v_l1n, v_l1v, v_l1g, 0
      ),
      (
        r.tenant_id, v_quote_id, 'product', v_a2,
        v_a2n, v_a2s, v_a2u, 1,
        round(v_a2g / 1.27)::int, v_a2g, 27, v_l2n, v_l2v, v_l2g, 1
      );
    end if;

    ------------------------------------------------------------------
    -- Quote sent · DD-SIN-10×2 · Fiókkirály
    ------------------------------------------------------------------
    select c.id, c.name, c.email, c.mobile,
           c.billing_name, coalesce(nullif(trim(c.billing_country), ''), 'Magyarország'),
           c.billing_city, c.billing_postal_code, c.billing_street,
           c.billing_house_number, c.billing_tax_number
    into v_cust, v_cust_name, v_email, v_mobile,
         v_b_name, v_b_country, v_b_city, v_b_zip, v_b_street, v_b_house, v_b_tax
    from public.customers c
    where c.tenant_id = r.tenant_id and c.deleted_at is null and c.name = 'Fiókkirály Bt.'
    limit 1;

    select a.id, a.name, a.sku, coalesce(u.shortform, 'db'), a.price_gross::int
    into v_a1, v_a1n, v_a1s, v_a1u, v_a1g
    from public.accessories a
    left join public.units u on u.id = a.unit_id
    where a.tenant_id = r.tenant_id and a.deleted_at is null and a.sku = 'DD-SIN-10'
    limit 1;

    if v_cust is not null and v_a1 is not null then
      select total_net, total_vat, total_gross into v_tn, v_tv, v_tg from public._free_seed_vat_split(v_a1g * 2);

      insert into public.sales_quotes (
        tenant_id, warehouse_id, customer_id, quote_number, status,
        customer_name_snapshot, customer_email_snapshot, customer_mobile_snapshot,
        subtotal_net, total_vat, total_gross, valid_until, note, sent_at,
        billing_name_snapshot, billing_country_snapshot, billing_city_snapshot,
        billing_postal_code_snapshot, billing_street_snapshot,
        billing_house_number_snapshot, billing_tax_number_snapshot,
        created_at, updated_at
      ) values (
        r.tenant_id, v_wh, v_cust, 'A-SEED-002', 'sent',
        v_cust_name, v_email, v_mobile,
        v_tn, v_tv, v_tg, current_date + 10, 'free-seed', now() - interval '2 days',
        coalesce(v_b_name, v_cust_name), v_b_country, v_b_city,
        v_b_zip, v_b_street, v_b_house, v_b_tax,
        now() - interval '3 days', now() - interval '2 days'
      ) returning id into v_quote_id;

      insert into public.sales_quote_items (
        tenant_id, sales_quote_id, item_kind, accessory_id,
        name_snapshot, sku_snapshot, unit_shortform, quantity,
        unit_price_net, unit_price_gross, tax_rate_percent,
        total_net, total_vat, total_gross, sort_order
      ) values (
        r.tenant_id, v_quote_id, 'product', v_a1,
        v_a1n, v_a1s, v_a1u, 2,
        round(v_a1g / 1.27)::int, v_a1g, 27, v_tn, v_tv, v_tg, 0
      );
    end if;

    ------------------------------------------------------------------
    -- Quote accepted · VZ-PANT-09 · Bútorvarázs · → E-SEED-005
    ------------------------------------------------------------------
    select c.id, c.name, c.email, c.mobile,
           c.billing_name, coalesce(nullif(trim(c.billing_country), ''), 'Magyarország'),
           c.billing_city, c.billing_postal_code, c.billing_street,
           c.billing_house_number, c.billing_tax_number
    into v_cust, v_cust_name, v_email, v_mobile,
         v_b_name, v_b_country, v_b_city, v_b_zip, v_b_street, v_b_house, v_b_tax
    from public.customers c
    where c.tenant_id = r.tenant_id and c.deleted_at is null and c.name = 'Bútorvarázs Kft.'
    limit 1;

    select a.id, a.name, a.sku, coalesce(u.shortform, 'db'), a.price_gross::int
    into v_a1, v_a1n, v_a1s, v_a1u, v_a1g
    from public.accessories a
    left join public.units u on u.id = a.unit_id
    where a.tenant_id = r.tenant_id and a.deleted_at is null and a.sku = 'VZ-PANT-09'
    limit 1;

    select id into v_sale_id
    from public.sales_orders
    where tenant_id = r.tenant_id and deleted_at is null and sale_number = 'E-SEED-005'
    limit 1;

    if v_cust is not null and v_a1 is not null then
      select total_net, total_vat, total_gross into v_tn, v_tv, v_tg from public._free_seed_vat_split(v_a1g);

      insert into public.sales_quotes (
        tenant_id, warehouse_id, customer_id, quote_number, status,
        customer_name_snapshot, customer_email_snapshot, customer_mobile_snapshot,
        subtotal_net, total_vat, total_gross, valid_until, note,
        converted_sale_id, sent_at, accepted_at,
        billing_name_snapshot, billing_country_snapshot, billing_city_snapshot,
        billing_postal_code_snapshot, billing_street_snapshot,
        billing_house_number_snapshot, billing_tax_number_snapshot,
        created_at, updated_at
      ) values (
        r.tenant_id, v_wh, v_cust, 'A-SEED-003', 'accepted',
        v_cust_name, v_email, v_mobile,
        v_tn, v_tv, v_tg, current_date + 7, 'free-seed',
        v_sale_id, now() - interval '4 days', now() - interval '3 days',
        coalesce(v_b_name, v_cust_name), v_b_country, v_b_city,
        v_b_zip, v_b_street, v_b_house, v_b_tax,
        now() - interval '5 days', now() - interval '3 days'
      ) returning id into v_quote_id;

      insert into public.sales_quote_items (
        tenant_id, sales_quote_id, item_kind, accessory_id,
        name_snapshot, sku_snapshot, unit_shortform, quantity,
        unit_price_net, unit_price_gross, tax_rate_percent,
        total_net, total_vat, total_gross, sort_order
      ) values (
        r.tenant_id, v_quote_id, 'product', v_a1,
        v_a1n, v_a1s, v_a1u, 1,
        round(v_a1g / 1.27)::int, v_a1g, 27, v_tn, v_tv, v_tg, 0
      );
    end if;
  end loop;
end $$;

drop function if exists public._free_seed_vat_split(numeric);

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: törzs, termékek, ügyfelek, POS, értékesítések, árajánlatok.',
  updated_at = now()
where key = 'ingyenes';
