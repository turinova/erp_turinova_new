-- Ingyenes: POS számla kapcsoló ki (ha 20261061 már lefutott a seed nélkül).

insert into public.tenant_pos_settings (tenant_id, show_invoice_button, stock_policy, allow_cash, allow_card, allow_split)
select t.id, false, 'warn', true, true, true
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and not exists (
    select 1 from public.tenant_pos_settings s where s.tenant_id = t.id
  );

update public.tenant_pos_settings s
set show_invoice_button = false
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where s.tenant_id = t.id
  and p.key = 'ingyenes';
