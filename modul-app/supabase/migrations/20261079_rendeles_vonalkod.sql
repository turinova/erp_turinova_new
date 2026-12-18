-- 20261079_rendeles_vonalkod.sql
-- Idempotens vonalkód: meglévő kód vissza, új Turinova kód (R-T…) csak ha üres.
-- Soha nem írja felül a meglévő quotes.barcode értéket.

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

  -- Következő R-T sorszám a tenant élő R-T kódjai közül.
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

  -- Párhuzamos kiadás: a másik tranzakció már beírhatott kódot.
  select btrim(barcode) into v_kod
    from public.quotes
   where id = q.id;

  if v_kod is null or v_kod = '' then
    raise exception 'Nem sikerült vonalkódot kiosztani.';
  end if;

  return v_kod;
end;
$$;

revoke all on function public.rendeles_vonalkod(uuid) from public, anon;
grant execute on function public.rendeles_vonalkod(uuid) to authenticated;

comment on function public.rendeles_vonalkod(uuid) is
  'Get-or-create quotes.barcode. Existing (R-B/R-T/egyéb) soha nem overwrite. Új = R-T00001…';
