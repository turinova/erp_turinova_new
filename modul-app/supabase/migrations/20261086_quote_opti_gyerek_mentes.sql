-- Opti mentés: quote_panels azonosító megőrzése + anyagsorok cseréje egy tranzakcióban.
-- Meglévő id (ehhez a quote-hoz) → UPDATE. Minden más tétel → új UUID.
-- A kliens id INSERT-nél nem kerül a táblába. Hiányzó tétel törlődik.
-- Vissza: a panelek UUID-jai a bemeneti sorrendben.

create or replace function public.quote_opti_gyerek_mentes(
  p_quote_id uuid,
  p_panels jsonb,
  p_materials jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_quote uuid;
  v_panel jsonb;
  v_line jsonb;
  v_edge jsonb;
  v_service jsonb;
  v_raw text;
  v_keep uuid;
  v_new uuid;
  v_line_id uuid;
  v_seen uuid[] := '{}';
  v_ids uuid[] := '{}';
  v_sort integer;
  i integer;
begin
  if p_quote_id is null then
    raise exception 'Hiányzik az ajánlat.';
  end if;
  if p_panels is null or jsonb_typeof(p_panels) <> 'array' then
    raise exception 'A panelek listája érvénytelen.';
  end if;
  if p_materials is null or jsonb_typeof(p_materials) <> 'array' then
    raise exception 'Az anyagsorok listája érvénytelen.';
  end if;

  select q.id
    into v_quote
    from public.quotes q
   where q.id = p_quote_id
     and q.deleted_at is null
   for update;

  if v_quote is null then
    raise exception 'Az árajánlat nem található.';
  end if;

  for i in 0 .. jsonb_array_length(p_panels) - 1 loop
    v_panel := p_panels -> i;
    if v_panel is null or jsonb_typeof(v_panel) <> 'object' then
      raise exception 'Érvénytelen panel a mentésben.';
    end if;

    v_keep := null;
    v_raw := nullif(btrim(coalesce(v_panel ->> 'id', '')), '');
    if v_raw is not null then
      begin
        v_keep := v_raw::uuid;
      exception
        when invalid_text_representation then
          v_keep := null;
      end;
    end if;

    v_sort := coalesce((v_panel ->> 'sort_index')::integer, i);

    if v_keep is not null
       and v_keep <> all (v_seen)
       and exists (
         select 1
           from public.quote_panels p
          where p.id = v_keep
            and p.quote_id = p_quote_id
       )
    then
      update public.quote_panels
         set sheet_material_id = (v_panel ->> 'sheet_material_id')::uuid,
             grain_mm = (v_panel ->> 'grain_mm')::integer,
             cross_mm = (v_panel ->> 'cross_mm')::integer,
             quantity = (v_panel ->> 'quantity')::integer,
             label = nullif(v_panel ->> 'label', ''),
             edge_a_id = nullif(v_panel ->> 'edge_a_id', '')::uuid,
             edge_b_id = nullif(v_panel ->> 'edge_b_id', '')::uuid,
             edge_c_id = nullif(v_panel ->> 'edge_c_id', '')::uuid,
             edge_d_id = nullif(v_panel ->> 'edge_d_id', '')::uuid,
             edge_ferde_id = nullif(v_panel ->> 'edge_ferde_id', '')::uuid,
             sort_index = v_sort,
             duplungolas = coalesce((v_panel ->> 'duplungolas')::boolean, false),
             szogvagas = coalesce((v_panel ->> 'szogvagas')::boolean, false),
             szogvagas_corners = coalesce(v_panel -> 'szogvagas_corners', '[]'::jsonb),
             szog_kind = nullif(v_panel ->> 'szog_kind', ''),
             szog_trap_short_mm = nullif(v_panel ->> 'szog_trap_short_mm', '')::integer,
             szog_trap_axis = nullif(v_panel ->> 'szog_trap_axis', ''),
             panthelyfuras_quantity = coalesce((v_panel ->> 'panthelyfuras_quantity')::integer, 0),
             panthelyfuras_oldal = nullif(v_panel ->> 'panthelyfuras_oldal', '')
       where id = v_keep
         and quote_id = p_quote_id;

      v_seen := array_append(v_seen, v_keep);
      v_ids := array_append(v_ids, v_keep);
    else
      insert into public.quote_panels (
        quote_id,
        sheet_material_id,
        grain_mm,
        cross_mm,
        quantity,
        label,
        edge_a_id,
        edge_b_id,
        edge_c_id,
        edge_d_id,
        edge_ferde_id,
        sort_index,
        duplungolas,
        szogvagas,
        szogvagas_corners,
        szog_kind,
        szog_trap_short_mm,
        szog_trap_axis,
        panthelyfuras_quantity,
        panthelyfuras_oldal
      ) values (
        p_quote_id,
        (v_panel ->> 'sheet_material_id')::uuid,
        (v_panel ->> 'grain_mm')::integer,
        (v_panel ->> 'cross_mm')::integer,
        (v_panel ->> 'quantity')::integer,
        nullif(v_panel ->> 'label', ''),
        nullif(v_panel ->> 'edge_a_id', '')::uuid,
        nullif(v_panel ->> 'edge_b_id', '')::uuid,
        nullif(v_panel ->> 'edge_c_id', '')::uuid,
        nullif(v_panel ->> 'edge_d_id', '')::uuid,
        nullif(v_panel ->> 'edge_ferde_id', '')::uuid,
        v_sort,
        coalesce((v_panel ->> 'duplungolas')::boolean, false),
        coalesce((v_panel ->> 'szogvagas')::boolean, false),
        coalesce(v_panel -> 'szogvagas_corners', '[]'::jsonb),
        nullif(v_panel ->> 'szog_kind', ''),
        nullif(v_panel ->> 'szog_trap_short_mm', '')::integer,
        nullif(v_panel ->> 'szog_trap_axis', ''),
        coalesce((v_panel ->> 'panthelyfuras_quantity')::integer, 0),
        nullif(v_panel ->> 'panthelyfuras_oldal', '')
      )
      returning id into v_new;

      v_ids := array_append(v_ids, v_new);
    end if;
  end loop;

  delete from public.quote_panels
   where quote_id = p_quote_id
     and id <> all (v_ids);

  delete from public.quote_material_lines
   where quote_id = p_quote_id;

  for i in 0 .. jsonb_array_length(p_materials) - 1 loop
    v_line := p_materials -> i;
    if v_line is null or jsonb_typeof(v_line) <> 'object' then
      raise exception 'Érvénytelen anyagsor a mentésben.';
    end if;

    insert into public.quote_material_lines (
      quote_id,
      sheet_material_id,
      material_name,
      board_grain_mm,
      board_cross_mm,
      thickness_mm,
      on_stock,
      price_per_sqm,
      vat_rate,
      usage_limit,
      waste_multi,
      boards_charged,
      charged_sqm,
      pricing_method,
      material_net,
      material_vat,
      material_gross,
      edge_length_m,
      edge_net,
      edge_vat,
      edge_gross,
      cutting_length_m,
      cutting_net,
      cutting_vat,
      cutting_gross,
      total_net,
      total_vat,
      total_gross
    ) values (
      p_quote_id,
      (v_line ->> 'sheet_material_id')::uuid,
      v_line ->> 'material_name',
      (v_line ->> 'board_grain_mm')::integer,
      (v_line ->> 'board_cross_mm')::integer,
      (v_line ->> 'thickness_mm')::numeric,
      coalesce((v_line ->> 'on_stock')::boolean, false),
      (v_line ->> 'price_per_sqm')::numeric,
      (v_line ->> 'vat_rate')::numeric,
      (v_line ->> 'usage_limit')::numeric,
      (v_line ->> 'waste_multi')::numeric,
      coalesce((v_line ->> 'boards_charged')::integer, 0),
      coalesce((v_line ->> 'charged_sqm')::numeric, 0),
      v_line ->> 'pricing_method',
      (v_line ->> 'material_net')::numeric,
      (v_line ->> 'material_vat')::numeric,
      (v_line ->> 'material_gross')::numeric,
      coalesce((v_line ->> 'edge_length_m')::numeric, 0),
      coalesce((v_line ->> 'edge_net')::numeric, 0),
      coalesce((v_line ->> 'edge_vat')::numeric, 0),
      coalesce((v_line ->> 'edge_gross')::numeric, 0),
      coalesce((v_line ->> 'cutting_length_m')::numeric, 0),
      coalesce((v_line ->> 'cutting_net')::numeric, 0),
      coalesce((v_line ->> 'cutting_vat')::numeric, 0),
      coalesce((v_line ->> 'cutting_gross')::numeric, 0),
      (v_line ->> 'total_net')::numeric,
      (v_line ->> 'total_vat')::numeric,
      (v_line ->> 'total_gross')::numeric
    )
    returning id into v_line_id;

    if jsonb_typeof(v_line -> 'edges') = 'array' then
      for v_edge in
        select value from jsonb_array_elements(v_line -> 'edges')
      loop
        insert into public.quote_edge_lines (
          quote_material_line_id,
          edge_material_id,
          edge_name,
          length_m,
          price_per_m,
          net_price,
          vat_amount,
          gross_price
        ) values (
          v_line_id,
          (v_edge ->> 'edge_material_id')::uuid,
          v_edge ->> 'edge_name',
          (v_edge ->> 'length_m')::numeric,
          (v_edge ->> 'price_per_m')::numeric,
          (v_edge ->> 'net_price')::numeric,
          (v_edge ->> 'vat_amount')::numeric,
          (v_edge ->> 'gross_price')::numeric
        );
      end loop;
    end if;

    if jsonb_typeof(v_line -> 'services') = 'array' then
      for v_service in
        select value from jsonb_array_elements(v_line -> 'services')
      loop
        insert into public.quote_service_lines (
          quote_material_line_id,
          service_type,
          quantity,
          unit,
          unit_price_net,
          net_price,
          vat_amount,
          gross_price
        ) values (
          v_line_id,
          v_service ->> 'service_type',
          (v_service ->> 'quantity')::numeric,
          v_service ->> 'unit',
          (v_service ->> 'unit_price_net')::numeric,
          (v_service ->> 'net_price')::numeric,
          (v_service ->> 'vat_amount')::numeric,
          (v_service ->> 'gross_price')::numeric
        );
      end loop;
    end if;
  end loop;

  return to_jsonb(v_ids);
end;
$$;

comment on function public.quote_opti_gyerek_mentes(uuid, jsonb, jsonb) is
  'Opti gyerek sorok: meglévő quote_panels id megmarad, új tétel új UUID, anyagsorok cseréje egy tranzakcióban.';

revoke all on function public.quote_opti_gyerek_mentes(uuid, jsonb, jsonb)
  from public, anon;
grant execute on function public.quote_opti_gyerek_mentes(uuid, jsonb, jsonb)
  to authenticated, service_role;

notify pgrst, 'reload schema';
