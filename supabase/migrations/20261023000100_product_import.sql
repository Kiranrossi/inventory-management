-- Modulr Stock: default categories and bulk product import.

insert into public.categories (name, sort_order) values
  ('Core materials', 1),
  ('Finish materials', 2),
  ('Edge bands', 3),
  ('Hardware', 4)
on conflict (name) do nothing;

-- ---------------------------------------------------------------------------
-- Import a product list with opening stock (owner only), all or nothing.
--
-- p_rows: [{"name": "...", "category": "Hardware", "unit": "piece",
--           "min_level": 100, "reorder_qty": null, "opening_qty": 250,
--           "brand": null, "sheet_size": null, "erp_code": null}, ...]
--
-- Unknown categories are created. A name that already exists (after
-- normalizing spacing and case), or appears twice in the file, stops the
-- whole import so nothing is half-loaded.
-- ---------------------------------------------------------------------------

create function public.import_products(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user       uuid := public.require_owner();
  v_problem    text;
  v_product_id bigint;
  v_count      integer := 0;
  r            record;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'import_empty';
  end if;

  select string_agg(coalesce(nullif(btrim(x.name), ''), '(no name)'), ', ')
    into v_problem
    from jsonb_to_recordset(p_rows) as x(name text, category text, unit text, min_level numeric, opening_qty numeric)
   where length(btrim(coalesce(x.name, ''))) = 0
      or length(btrim(coalesce(x.category, ''))) = 0
      or x.unit is null
      or x.unit not in (select unnest(enum_range(null::public.stock_unit))::text)
      or coalesce(x.min_level, 0) < 0
      or coalesce(x.opening_qty, 0) < 0;
  if v_problem is not null then
    raise exception 'import_invalid_rows' using detail = v_problem;
  end if;

  select string_agg(dupe, ', ')
    into v_problem
    from (select min(btrim(x.name)) as dupe
            from jsonb_to_recordset(p_rows) as x(name text)
           group by public.normalize_item_name(x.name)
          having count(*) > 1) d;
  if v_problem is not null then
    raise exception 'import_duplicate_names' using detail = v_problem;
  end if;

  select string_agg(p.name, ', ' order by p.name)
    into v_problem
    from jsonb_to_recordset(p_rows) as x(name text)
    join public.products p on p.match_key = public.normalize_item_name(x.name);
  if v_problem is not null then
    raise exception 'import_products_exist' using detail = v_problem;
  end if;

  insert into public.categories (name)
  select distinct btrim(x.category)
    from jsonb_to_recordset(p_rows) as x(category text)
  on conflict (name) do nothing;

  for r in
    select *
      from jsonb_to_recordset(p_rows) as x(
        name text, category text, unit text, min_level numeric, reorder_qty numeric,
        opening_qty numeric, brand text, sheet_size text, erp_code text)
  loop
    insert into public.products
      (name, category_id, unit, min_level, reorder_qty, brand, sheet_size, erp_code, created_by)
    values (
      btrim(r.name),
      (select id from public.categories where name = btrim(r.category)),
      r.unit::public.stock_unit,
      coalesce(r.min_level, 0),
      nullif(r.reorder_qty, 0),
      nullif(btrim(r.brand), ''),
      nullif(btrim(r.sheet_size), ''),
      nullif(btrim(r.erp_code), ''),
      v_user)
    returning id into v_product_id;

    if coalesce(r.opening_qty, 0) > 0 then
      -- New row, nobody else can hold its lock yet.
      perform public._apply_movement(v_product_id, r.opening_qty, 'opening', v_user, null, null, 'Opening stock (import)');
    end if;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- Supabase grants execute on new functions to everyone by default.
revoke execute on function public.import_products(jsonb) from public, anon;
grant execute on function public.import_products(jsonb) to authenticated;
