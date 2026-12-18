-- 20261083_gyartasba_adas_turinova.sql
-- Turinova: kiadás-snapshot + quote gyártásba adás EGY tranzakcióban.
-- Ha a quote update bukik, a kiadás insert is visszavonódik.
--
-- Guardok: terv gép = p_machine_id; R-B (Korpusz) tiltva; vonalkód = rendeles_vonalkod.

create or replace function public.gyartasba_adas_turinova(
  p_plan_id uuid,
  p_verzio integer,
  p_machine_id uuid,
  p_production_date date,
  p_planned_ready_date date
)
returns table (kiadas integer, uj boolean, barcode text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t public.quote_cutting_plans%rowtype;
  v_utolso text;
  v_status text;
  v_order text;
  v_quote_barcode text;
  v_updated uuid;
  v_kiadas integer;
  v_uj boolean;
  v_barcode text;
begin
  select * into t from public.quote_cutting_plans p where p.id = p_plan_id for update;
  if not found then
    raise exception 'Nincs ilyen szabásterv, vagy nincs jogod kiadni.';
  end if;
  if t.verzio <> p_verzio then
    raise exception 'A tervet közben módosították. Töltsd be újra.';
  end if;

  select q.status::text, q.order_number::text, nullif(btrim(q.barcode), '')
    into v_status, v_order, v_quote_barcode
    from public.quotes q
   where q.id = t.quote_id
     and q.tenant_id = t.tenant_id
     and q.deleted_at is null;
  if v_status is null then
    raise exception 'A megrendelés nem található.';
  end if;
  if v_order is null or length(trim(v_order)) = 0 then
    raise exception 'Nincs megrendelésszám — előbb alakítsd megrendeléssé.';
  end if;
  if v_status not in ('ordered', 'in_production') then
    raise exception 'Ebben az állapotban nem adható ki új szabásterv: %', v_status;
  end if;

  -- Korpusz R-B: Turinova pipeline tilos — klasszikus AssignProductionDialog.
  if v_quote_barcode is not null and v_quote_barcode ~* '^R-B' then
    raise exception 'Korpusz-rendelés — a klasszikus ablakkal add gyártásba.';
  end if;

  -- Gép ellenőrzés
  if not exists (
    select 1 from public.production_machines m
     where m.id = p_machine_id
       and m.tenant_id = t.tenant_id
       and m.active = true
       and m.deleted_at is null
  ) then
    raise exception 'A választott gyártógép nem elérhető.';
  end if;

  if p_machine_id <> t.machine_id then
    raise exception 'A szabásterv másik géphez készült. Válts gépet a szabástérképen.';
  end if;

  v_uj := true;
  if t.kiadas > 0 then
    select k.tartalom_hash into v_utolso
      from public.quote_cutting_plan_kiadasok k
     where k.plan_id = t.id and k.kiadas = t.kiadas;
    if v_utolso = t.tartalom_hash then
      v_kiadas := t.kiadas;
      v_uj := false;
    end if;
  end if;

  if v_uj then
    v_kiadas := t.kiadas + 1;
    insert into public.quote_cutting_plan_kiadasok
      (tenant_id, plan_id, kiadas, tartalom_hash, plan, csoportok, motor_verzio, panels_fingerprint, kiadta)
    values
      (t.tenant_id, t.id, v_kiadas, t.tartalom_hash, t.plan, t.csoportok, t.motor_verzio, t.panels_fingerprint, auth.uid());
    update public.quote_cutting_plans p set kiadas = v_kiadas where p.id = t.id;
  end if;

  update public.quotes q
     set production_machine_id = p_machine_id,
         production_date = p_production_date,
         planned_ready_date = p_planned_ready_date,
         status = 'in_production',
         in_production_at = coalesce(q.in_production_at, now()),
         updated_at = now()
   where q.id = t.quote_id
     and q.tenant_id = t.tenant_id
     and q.deleted_at is null
     and q.status in ('ordered', 'in_production')
  returning q.id into v_updated;

  if v_updated is null then
    raise exception 'Nem sikerült gyártásba adni (státusz változott).';
  end if;

  -- Get-or-create vonalkód ugyanebben a tranzakcióban (R-B/R-T megtartva).
  v_barcode := public.rendeles_vonalkod(t.quote_id);

  return query select v_kiadas, v_uj, v_barcode;
end;
$$;

comment on function public.gyartasba_adas_turinova(uuid, integer, uuid, date, date) is
  'Turinova: kiadás + quote in_production + vonalkód egy tranzakcióban. Terv gép egyezés; R-B tiltva.';

revoke all on function public.gyartasba_adas_turinova(uuid, integer, uuid, date, date)
  from public, anon;
grant execute on function public.gyartasba_adas_turinova(uuid, integer, uuid, date, date)
  to authenticated;
