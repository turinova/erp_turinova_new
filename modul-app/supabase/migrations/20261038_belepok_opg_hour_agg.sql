-- /belepok konverzió: napi órákra bontott OPG nyugta (cnc=0).

create or replace function public.belepok_opg_hour_agg(
  p_tenant_id uuid,
  p_day date
)
returns table (
  hour integer,
  receipt_count bigint,
  receipt_gross numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with hours as (
    select generate_series(0, 23) as hour
  ),
  receipts as (
    select
      extract(
        hour from (r.dts at time zone 'Europe/Budapest')
      )::integer as hour,
      count(*)::bigint as receipt_count,
      coalesce(sum(r.sum_gross), 0)::numeric as receipt_gross
    from public.nav_opg_receipts r
    where r.tenant_id = p_tenant_id
      and r.dts >= (p_day::timestamp at time zone 'Europe/Budapest')
      and r.dts < ((p_day + 1)::timestamp at time zone 'Europe/Budapest')
      and coalesce(r.cnc, '0') = '0'
    group by 1
  )
  select
    hours.hour,
    coalesce(receipts.receipt_count, 0)::bigint,
    coalesce(receipts.receipt_gross, 0)::numeric
  from hours
  left join receipts on receipts.hour = hours.hour
  order by hours.hour;
$$;

revoke all on function public.belepok_opg_hour_agg(uuid, date) from public;
grant execute on function public.belepok_opg_hour_agg(uuid, date) to authenticated;
grant execute on function public.belepok_opg_hour_agg(uuid, date) to service_role;
