-- Modulr Stock: numbers for the Reports page and the dashboard.
--
-- "Used" means taken by confirmed work orders, net of reversals. Both
-- functions run as the caller, so row level security still applies, and
-- weeks/months are counted in India time.

-- Usage per product since a date, with what's left now.
create function public.report_usage_by_product(p_from timestamptz)
returns table (
  product_id      bigint,
  name            text,
  category_name   text,
  category_sort   integer,
  unit            public.stock_unit,
  used            numeric,
  work_orders     integer,
  on_hand         numeric,
  min_level       numeric,
  stock_status    text,
  is_active       boolean
)
language sql
stable
set search_path = ''
as $$
  select
    p.id,
    p.name,
    p.category_name,
    p.category_sort_order,
    p.unit,
    coalesce(-sum(m.quantity), 0),
    -- Reversed work orders put everything back, so they don't count as "used in".
    count(distinct m.work_order_id) filter (where m.kind = 'consumption' and w.status = 'confirmed')::integer,
    p.on_hand,
    p.min_level,
    p.stock_status,
    p.is_active
  from public.product_overview p
  left join public.stock_movements m
    on m.product_id = p.id
   and m.kind in ('consumption', 'reversal')
   and m.created_at >= p_from
  left join public.work_orders w on w.id = m.work_order_id
  group by p.id, p.name, p.category_name, p.category_sort_order, p.unit, p.on_hand, p.min_level, p.stock_status, p.is_active
$$;

-- Usage per week or month and category (one unit per category in practice).
create function public.report_usage_series(p_from timestamptz, p_bucket text)
returns table (bucket date, category_name text, unit public.stock_unit, used numeric)
language sql
stable
set search_path = ''
as $$
  select
    date_trunc(case when p_bucket = 'month' then 'month' else 'week' end,
               m.created_at at time zone 'Asia/Kolkata')::date,
    c.name,
    p.unit,
    -sum(m.quantity)
  from public.stock_movements m
  join public.products p on p.id = m.product_id
  join public.categories c on c.id = p.category_id
  where m.kind in ('consumption', 'reversal')
    and m.created_at >= p_from
  group by 1, 2, 3
  having -sum(m.quantity) <> 0
  order by 1, 2
$$;

revoke execute on function
  public.report_usage_by_product(timestamptz),
  public.report_usage_series(timestamptz, text)
from public, anon;

grant execute on function
  public.report_usage_by_product(timestamptz),
  public.report_usage_series(timestamptz, text)
to authenticated;
