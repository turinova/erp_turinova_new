-- Ebéd: nap lunch_* null = követi a dolgozó alapját (ne bemásolt snapshot).
-- 1) day.lunch == emp.lunch → másolat volt, nullázás
-- 2) emp-nél nincs alap, de napon van lunch → stale másolat, nullázás

update public.hr_attendance_days d
set
  lunch_start = null,
  lunch_end = null,
  updated_at = now()
from public.hr_employees e
where d.employee_id = e.id
  and d.tenant_id = e.tenant_id
  and (
    (
      e.lunch_start is not null
      and e.lunch_end is not null
      and d.lunch_start is not null
      and d.lunch_end is not null
      and d.lunch_start::time = e.lunch_start::time
      and d.lunch_end::time = e.lunch_end::time
    )
    or (
      (e.lunch_start is null or e.lunch_end is null)
      and (d.lunch_start is not null or d.lunch_end is not null)
    )
  );

comment on column public.hr_attendance_days.lunch_start is
  'Nap override ebéd eleje. NULL = követi hr_employees.lunch_start.';
comment on column public.hr_attendance_days.lunch_end is
  'Nap override ebéd vége. NULL = követi hr_employees.lunch_end.';
