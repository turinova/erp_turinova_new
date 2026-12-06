-- Lean forgalom: napi aggregátum RPC (ne raw row dump a Next szerverre).
-- security invoker → RLS érvényes (tenant member select).

create or replace function public.forgalom_day_totals(
  p_tenant_id uuid,
  p_from date,
  p_to date,
  p_axis text default 'issue'
)
returns table (
  day date,
  receipt_gross numeric,
  receipt_count bigint,
  pay_cash numeric,
  pay_card numeric,
  pay_transfer numeric,
  invoice_net numeric,
  invoice_vat numeric,
  invoice_count bigint,
  receipt_storno bigint,
  invoice_storno_net numeric,
  median_basket numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  with days as (
    select d::date as day
    from generate_series(p_from, p_to, interval '1 day') as g(d)
  ),
  receipts as (
    select
      ((r.dts at time zone 'Europe/Budapest')::date) as day,
      coalesce(sum(r.sum_gross) filter (where coalesce(r.cnc, '0') = '0'), 0) as receipt_gross,
      count(*) filter (where coalesce(r.cnc, '0') = '0') as receipt_count,
      count(*) filter (where coalesce(r.cnc, '0') <> '0') as receipt_storno,
      coalesce(sum(r.pay_cash) filter (where coalesce(r.cnc, '0') = '0'), 0) as opg_cash,
      coalesce(sum(r.pay_card) filter (where coalesce(r.cnc, '0') = '0'), 0) as opg_card
    from public.nav_opg_receipts r
    where r.tenant_id = p_tenant_id
      and r.dts >= (p_from::timestamp at time zone 'Europe/Budapest')
      and r.dts < ((p_to + 1)::timestamp at time zone 'Europe/Budapest')
    group by 1
  ),
  receipt_medians as (
    select
      ((r.dts at time zone 'Europe/Budapest')::date) as day,
      percentile_cont(0.5) within group (order by r.sum_gross) as median_basket
    from public.nav_opg_receipts r
    where r.tenant_id = p_tenant_id
      and coalesce(r.cnc, '0') = '0'
      and r.dts >= (p_from::timestamp at time zone 'Europe/Budapest')
      and r.dts < ((p_to + 1)::timestamp at time zone 'Europe/Budapest')
    group by 1
  ),
  digests as (
    select
      case
        when lower(coalesce(p_axis, 'issue')) = 'delivery'
          then d.invoice_delivery_date
        else d.invoice_issue_date
      end as day,
      coalesce(sum(d.invoice_net_amount_huf), 0) as invoice_net,
      coalesce(sum(d.invoice_vat_amount_huf), 0) as invoice_vat,
      count(*) as invoice_count,
      coalesce(
        sum(
          case
            when upper(coalesce(d.invoice_operation, 'CREATE')) = 'STORNO'
              or coalesce(d.invoice_net_amount_huf, 0) < 0
            then abs(coalesce(d.invoice_net_amount_huf, 0))
            else 0
          end
        ),
        0
      ) as invoice_storno_net,
      coalesce(
        sum(
          case
            when upper(trim(coalesce(d.payment_method, ''))) = 'CASH'
            then coalesce(d.invoice_net_amount_huf, 0)
              + coalesce(d.invoice_vat_amount_huf, 0)
            else 0
          end
        ),
        0
      ) as inv_cash,
      coalesce(
        sum(
          case
            when upper(trim(coalesce(d.payment_method, ''))) = 'CARD'
            then coalesce(d.invoice_net_amount_huf, 0)
              + coalesce(d.invoice_vat_amount_huf, 0)
            else 0
          end
        ),
        0
      ) as inv_card,
      coalesce(
        sum(
          case
            when upper(trim(coalesce(d.payment_method, ''))) not in ('CASH', 'CARD')
            then coalesce(d.invoice_net_amount_huf, 0)
              + coalesce(d.invoice_vat_amount_huf, 0)
            else 0
          end
        ),
        0
      ) as inv_transfer
    from public.nav_outbound_digests d
    where d.tenant_id = p_tenant_id
      and (
        (
          lower(coalesce(p_axis, 'issue')) = 'delivery'
          and d.invoice_delivery_date >= p_from
          and d.invoice_delivery_date <= p_to
        )
        or (
          lower(coalesce(p_axis, 'issue')) <> 'delivery'
          and d.invoice_issue_date >= p_from
          and d.invoice_issue_date <= p_to
        )
      )
    group by 1
  )
  select
    days.day,
    coalesce(r.receipt_gross, 0)::numeric as receipt_gross,
    coalesce(r.receipt_count, 0)::bigint as receipt_count,
    (coalesce(r.opg_cash, 0) + coalesce(g.inv_cash, 0))::numeric as pay_cash,
    (coalesce(r.opg_card, 0) + coalesce(g.inv_card, 0))::numeric as pay_card,
    coalesce(g.inv_transfer, 0)::numeric as pay_transfer,
    coalesce(g.invoice_net, 0)::numeric as invoice_net,
    coalesce(g.invoice_vat, 0)::numeric as invoice_vat,
    coalesce(g.invoice_count, 0)::bigint as invoice_count,
    coalesce(r.receipt_storno, 0)::bigint as receipt_storno,
    coalesce(g.invoice_storno_net, 0)::numeric as invoice_storno_net,
    m.median_basket::numeric as median_basket
  from days
  left join receipts r on r.day = days.day
  left join receipt_medians m on m.day = days.day
  left join digests g on g.day = days.day
  order by days.day;
$$;

comment on function public.forgalom_day_totals(uuid, date, date, text) is
  'Forgalom lean napi aggregátum: OPG + outbound digest (payment_method).';

grant execute on function public.forgalom_day_totals(uuid, date, date, text)
  to authenticated;
