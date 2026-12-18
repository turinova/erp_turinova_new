-- 20261080_rendeles_vonalkod_rt5.sql
-- Turinova kód forma: R-T00001 (5 számjegy, nullával). Meglévő kód soha nem overwrite.

create or replace function public.rendeles_vonalkod(p_quote_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  q public.quotes%rowtype;
  v_next bigint;
  v_kod text;
begin
  select * into q
    from public.quotes
   where id = p_quote_id
     and deleted_at is null
   for update;

  if not found then
    raise exception 'Nincs ilyen rendelés, vagy nincs jogod.';
  end if;

  if q.barcode is not null and btrim(q.barcode) <> '' then
    return btrim(q.barcode);
  end if;

  -- Következő R-T sorszám (R-T1 és R-T00001 egyaránt számként).
  select coalesce(
    max(
      nullif(
        substring(btrim(barcode) from '^R-T([0-9]+)$'),
        ''
      )::bigint
    ),
    0
  ) + 1
    into v_next
    from public.quotes
   where tenant_id = q.tenant_id
     and deleted_at is null
     and barcode ~ '^R-T[0-9]+$';

  v_kod := 'R-T' || lpad(v_next::text, 5, '0');

  update public.quotes
     set barcode = v_kod,
         updated_at = now()
   where id = q.id
     and (barcode is null or btrim(barcode) = '');

  select btrim(barcode) into v_kod
    from public.quotes
   where id = q.id;

  if v_kod is null or v_kod = '' then
    raise exception 'Nem sikerült vonalkódot kiosztani.';
  end if;

  return v_kod;
end;
$$;

comment on function public.rendeles_vonalkod(uuid) is
  'Get-or-create quotes.barcode. Existing soha nem overwrite. Új Turinova = R-T00001…';
