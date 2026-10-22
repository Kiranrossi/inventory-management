-- Modulr Stock: the only code paths that change stock.
--
-- Each function runs as one transaction: either every movement is written or
-- none is. Product stock rows are locked in product-id order so that two people
-- confirming at the same moment queue up instead of overwriting each other.
--
-- Errors are raised with a machine-readable message (e.g. 'insufficient_stock')
-- and, where useful, a JSON detail. lib/db/errors.ts turns them into plain text.

-- ---------------------------------------------------------------------------
-- Who is calling
-- ---------------------------------------------------------------------------

create function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

create function public.is_active_user()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.current_app_role() is not null
$$;

create function public.is_owner()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(public.current_app_role() = 'owner', false)
$$;

create function public.require_active_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.is_active_user() then
    raise exception 'not_authorized';
  end if;
  return auth.uid();
end;
$$;

create function public.require_owner()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.is_owner() then
    raise exception 'owner_only';
  end if;
  return auth.uid();
end;
$$;

-- ---------------------------------------------------------------------------
-- Internal: write one movement and update the running total.
-- Callers must already hold the lock on the product_stock row.
-- ---------------------------------------------------------------------------

create function public._apply_movement(
  p_product_id    bigint,
  p_quantity      numeric,
  p_kind          public.movement_kind,
  p_user          uuid,
  p_work_order_id bigint default null,
  p_receipt_id    bigint default null,
  p_reason        text default null
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance numeric;
begin
  update public.product_stock
     set on_hand = on_hand + p_quantity,
         updated_at = now()
   where product_id = p_product_id
  returning on_hand into v_balance;

  if not found then
    raise exception 'product_not_found' using detail = p_product_id::text;
  end if;

  insert into public.stock_movements
    (product_id, kind, quantity, balance_after, work_order_id, receipt_id, reason, created_by)
  values
    (p_product_id, p_kind, p_quantity, v_balance, p_work_order_id, p_receipt_id, p_reason, p_user);

  return v_balance;
end;
$$;

-- ---------------------------------------------------------------------------
-- Confirm a work order: deduct every matched line.
--
-- Shortages: by default the confirmation is refused with the list of
-- shortages. Only the owner may confirm anyway (p_allow_shortage = true);
-- stock then goes below zero and the product shows as 'negative'.
-- ---------------------------------------------------------------------------

create function public.confirm_work_order(
  p_work_order_id  bigint,
  p_allow_shortage boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user       uuid := public.require_active_user();
  v_wo         public.work_orders;
  v_shortages  jsonb;
  v_inactive   text;
  r            record;
begin
  select * into v_wo from public.work_orders where id = p_work_order_id for update;
  if not found then
    raise exception 'work_order_not_found';
  end if;
  if v_wo.status <> 'draft' then
    raise exception 'work_order_not_draft' using detail = v_wo.status::text;
  end if;

  if not exists (select 1 from public.work_order_lines where work_order_id = p_work_order_id) then
    raise exception 'work_order_empty';
  end if;

  if exists (select 1 from public.work_order_lines
              where work_order_id = p_work_order_id and product_id is null) then
    raise exception 'work_order_has_unmatched_lines';
  end if;

  if v_wo.wo_number is not null and exists (
    select 1 from public.work_orders
     where wo_number = v_wo.wo_number and status = 'confirmed' and id <> v_wo.id
  ) then
    raise exception 'work_order_number_already_confirmed' using detail = v_wo.wo_number;
  end if;

  select string_agg(p.name, ', ' order by p.name) into v_inactive
    from public.products p
   where not p.is_active
     and p.id in (select product_id from public.work_order_lines where work_order_id = p_work_order_id);
  if v_inactive is not null then
    raise exception 'product_inactive' using detail = v_inactive;
  end if;

  -- Lock stock rows in a fixed order to avoid deadlocks.
  perform 1
     from public.product_stock
    where product_id in (select product_id from public.work_order_lines where work_order_id = p_work_order_id)
    order by product_id
      for update;

  select jsonb_agg(jsonb_build_object(
           'product_id', p.id,
           'name', p.name,
           'unit', p.unit,
           'needed', need.qty,
           'on_hand', s.on_hand,
           'short_by', need.qty - s.on_hand)
         order by p.name)
    into v_shortages
    from (select product_id, sum(quantity) as qty
            from public.work_order_lines
           where work_order_id = p_work_order_id
           group by product_id) need
    join public.product_stock s on s.product_id = need.product_id
    join public.products p on p.id = need.product_id
   where s.on_hand < need.qty;

  if v_shortages is not null then
    if not p_allow_shortage then
      raise exception 'insufficient_stock' using detail = v_shortages::text;
    end if;
    if not public.is_owner() then
      raise exception 'shortage_needs_owner' using detail = v_shortages::text;
    end if;
  end if;

  for r in
    select product_id, sum(quantity) as qty
      from public.work_order_lines
     where work_order_id = p_work_order_id
     group by product_id
     order by product_id
  loop
    perform public._apply_movement(r.product_id, -r.qty, 'consumption', v_user, p_work_order_id);
  end loop;

  update public.work_orders
     set status = 'confirmed',
         confirmed_by = v_user,
         confirmed_at = now(),
         shortage_override = v_shortages is not null
   where id = p_work_order_id;

  -- A person has now verified every line, so remember how the document
  -- worded each product. The first confirmed meaning of a wording wins.
  insert into public.product_aliases (product_id, alias_text, created_by)
  select distinct on (public.normalize_item_name(l.raw_text)) l.product_id, l.raw_text, v_user
    from public.work_order_lines l
    join public.products p on p.id = l.product_id
   where l.work_order_id = p_work_order_id
     and public.normalize_item_name(l.raw_text) <> p.match_key
  on conflict (alias_key) do nothing;

  return jsonb_build_object(
    'work_order_id', p_work_order_id,
    'shortage_override', v_shortages is not null,
    'shortages', coalesce(v_shortages, '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Reverse a confirmed work order (owner only): puts back exactly what was taken.
-- ---------------------------------------------------------------------------

create function public.reverse_work_order(
  p_work_order_id bigint,
  p_reason        text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_owner();
  v_wo   public.work_orders;
  r      record;
begin
  if length(btrim(coalesce(p_reason, ''))) = 0 then
    raise exception 'reason_required';
  end if;

  select * into v_wo from public.work_orders where id = p_work_order_id for update;
  if not found then
    raise exception 'work_order_not_found';
  end if;
  if v_wo.status <> 'confirmed' then
    raise exception 'work_order_not_confirmed' using detail = v_wo.status::text;
  end if;

  perform 1
     from public.product_stock
    where product_id in (select product_id from public.stock_movements
                          where work_order_id = p_work_order_id and kind = 'consumption')
    order by product_id
      for update;

  for r in
    select product_id, -sum(quantity) as qty
      from public.stock_movements
     where work_order_id = p_work_order_id and kind = 'consumption'
     group by product_id
     order by product_id
  loop
    perform public._apply_movement(r.product_id, r.qty, 'reversal', v_user, p_work_order_id, null, btrim(p_reason));
  end loop;

  update public.work_orders
     set status = 'reversed',
         reversed_by = v_user,
         reversed_at = now(),
         reversal_reason = btrim(p_reason)
   where id = p_work_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Receive stock from a supplier.
-- p_lines: [{"product_id": 1, "quantity": 10, "unit_cost": 1450.00}, ...]
-- ---------------------------------------------------------------------------

create function public.receive_stock(
  p_lines       jsonb,
  p_supplier_id bigint default null,
  p_invoice_no  text default null,
  p_received_on date default current_date,
  p_notes       text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user       uuid := public.require_active_user();
  v_receipt_id bigint;
  r            record;
begin
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'receipt_empty';
  end if;

  if exists (select 1
               from jsonb_to_recordset(p_lines) as l(product_id bigint, quantity numeric)
              where l.product_id is null or l.quantity is null or l.quantity <= 0) then
    raise exception 'receipt_invalid_line';
  end if;

  if exists (select 1
               from jsonb_to_recordset(p_lines) as l(product_id bigint)
               left join public.products p on p.id = l.product_id
              where p.id is null or not p.is_active) then
    raise exception 'product_not_found';
  end if;

  insert into public.receipts (supplier_id, invoice_no, received_on, notes, created_by)
  values (p_supplier_id, nullif(btrim(p_invoice_no), ''), coalesce(p_received_on, current_date),
          nullif(btrim(p_notes), ''), v_user)
  returning id into v_receipt_id;

  insert into public.receipt_lines (receipt_id, product_id, quantity, unit_cost)
  select v_receipt_id, l.product_id, l.quantity, l.unit_cost
    from jsonb_to_recordset(p_lines) as l(product_id bigint, quantity numeric, unit_cost numeric);

  perform 1 from public.product_stock
    where product_id in (select l.product_id from jsonb_to_recordset(p_lines) as l(product_id bigint))
    order by product_id
      for update;

  for r in
    select l.product_id, sum(l.quantity) as qty
      from jsonb_to_recordset(p_lines) as l(product_id bigint, quantity numeric)
     group by l.product_id
     order by l.product_id
  loop
    perform public._apply_movement(r.product_id, r.qty, 'receipt', v_user, null, v_receipt_id);
  end loop;

  return v_receipt_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Set the stock of one product to a counted figure (owner only).
-- The first figure ever entered is recorded as 'opening' stock.
-- ---------------------------------------------------------------------------

create function public.set_stock_level(
  p_product_id bigint,
  p_counted    numeric,
  p_reason     text default null
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user     uuid := public.require_owner();
  v_on_hand  numeric;
  v_kind     public.movement_kind;
begin
  if p_counted is null or p_counted < 0 then
    raise exception 'invalid_quantity';
  end if;

  select on_hand into v_on_hand
    from public.product_stock
   where product_id = p_product_id
     for update;
  if not found then
    raise exception 'product_not_found' using detail = p_product_id::text;
  end if;

  if p_counted = v_on_hand then
    return v_on_hand;
  end if;

  if exists (select 1 from public.stock_movements where product_id = p_product_id) then
    v_kind := 'adjustment';
    if length(btrim(coalesce(p_reason, ''))) = 0 then
      raise exception 'reason_required';
    end if;
  else
    v_kind := 'opening';
  end if;

  return public._apply_movement(
    p_product_id, p_counted - v_on_hand, v_kind, v_user, null, null,
    coalesce(nullif(btrim(p_reason), ''), 'Opening stock'));
end;
$$;

-- ---------------------------------------------------------------------------
-- Team management (owner only). Refuses to remove the last active owner.
-- ---------------------------------------------------------------------------

create function public.set_member_access(
  p_user_id   uuid,
  p_role      public.app_role,
  p_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_owner();
  perform pg_advisory_xact_lock(hashtext('profiles_owner_guard'));

  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'member_not_found';
  end if;

  if (p_role <> 'owner' or not p_is_active)
     and not exists (select 1 from public.profiles
                      where role = 'owner' and is_active and id <> p_user_id) then
    raise exception 'last_owner';
  end if;

  update public.profiles
     set role = p_role, is_active = p_is_active
   where id = p_user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Execute permissions: only the public API is callable by signed-in users.
-- ---------------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.normalize_item_name(text),
  public.current_app_role(),
  public.is_active_user(),
  public.is_owner(),
  public.confirm_work_order(bigint, boolean),
  public.reverse_work_order(bigint, text),
  public.receive_stock(jsonb, bigint, text, date, text),
  public.set_stock_level(bigint, numeric, text),
  public.set_member_access(uuid, public.app_role, boolean)
to authenticated;
