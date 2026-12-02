-- Home „Tegnapi bolt”: napi aggregátum OPG + outbound (ne raw row pull).

create or replace function public.home_bolt_day_agg(
  p_tenant_id uuid,
  p_from date,
  p_to date
)
returns table (
  day date,
  receipt_count bigint,
  receipt_gross numeric,
  invoice_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with days as (
    select generate_series(p_from, p_to, interval '1 day')::date as day
  ),
  receipts as (
    select
      ((r.dts at time zone 'Europe/Budapest')::date) as day,
      count(*)::bigint as receipt_count,
      coalesce(sum(r.sum_gross), 0)::numeric as receipt_gross
    from public.nav_opg_receipts r
    where r.tenant_id = p_tenant_id
      and r.dts >= (p_from::timestamp at time zone 'Europe/Budapest')
      and r.dts < ((p_to + 1)::timestamp at time zone 'Europe/Budapest')
      and coalesce(r.cnc, '0') = '0'
    group by 1
  ),
  invoices as (
    select
      d.invoice_issue_date as day,
      count(*)::bigint as invoice_count
    from public.nav_outbound_digests d
    where d.tenant_id = p_tenant_id
      and d.invoice_issue_date >= p_from
      and d.invoice_issue_date <= p_to
      and upper(coalesce(d.invoice_operation, 'CREATE')) <> 'STORNO'
    group by 1
  )
  select
    days.day,
    coalesce(receipts.receipt_count, 0)::bigint,
    coalesce(receipts.receipt_gross, 0)::numeric,
    coalesce(invoices.invoice_count, 0)::bigint
  from days
  left join receipts on receipts.day = days.day
  left join invoices on invoices.day = days.day
  order by days.day;
$$;

revoke all on function public.home_bolt_day_agg(uuid, date, date) from public;
grant execute on function public.home_bolt_day_agg(uuid, date, date) to authenticated;
grant execute on function public.home_bolt_day_agg(uuid, date, date) to service_role;
