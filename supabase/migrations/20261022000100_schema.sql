-- Modulr Stock: core schema.
--
-- Design rules:
--   * Stock is never edited directly. Every change is a row in stock_movements
--     (append-only), and product_stock.on_hand is a cached running total that
--     only the functions in the next migration may write.
--   * Products are matched by a normalized "match key", never by fuzzy guessing.
--     Text seen in documents is remembered in product_aliases once a person
--     confirms which product it means.

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.app_role as enum ('owner', 'staff');

-- Units a product is stocked in. Edge bands are stocked in millimetres.
create type public.stock_unit as enum ('sheet', 'mm', 'piece', 'set', 'kg', 'litre');

create type public.movement_kind as enum (
  'opening',      -- first stock figure entered for a product
  'receipt',      -- goods received from a supplier
  'consumption',  -- used by a confirmed work order
  'reversal',     -- a confirmed work order was undone
  'adjustment'    -- physical count / correction by the owner
);

create type public.work_order_status as enum ('draft', 'confirmed', 'reversed');

-- ---------------------------------------------------------------------------
-- Name normalization (mirrored in lib/matching/normalize.ts; keep in sync)
--
-- "2 x22mm 6953  Harbor Grey" and "2 x 22 mm 6953 Harbor Grey" must produce
-- the same key, because Infurnia prints the same item with different spacing.
-- ---------------------------------------------------------------------------

create function public.normalize_item_name(input text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              translate(lower(coalesce(input, '')), '×_', 'x '),
              '(\d)\s*x\s*(\d)', '\1 x \2', 'g'),       -- "2x22", "2 x22" -> "2 x 22"
            '(\d)\s*mm\M', '\1 mm', 'g'),                -- "22mm" -> "22 mm"
          '\s*-\s*', ' - ', 'g'),                        -- "Ply- Century" -> "ply - century"
        '\s*,\s*', ', ', 'g'),
      '\s+', ' ', 'g')
  )
$$;

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null check (length(btrim(full_name)) > 0),
  email       text not null,
  role        public.app_role not null default 'staff',
  is_active   boolean not null default false,
  created_at  timestamptz not null default now()
);

comment on column public.profiles.is_active is
  'New sign-ups start inactive until the owner approves them. The very first user becomes the active owner.';

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------

create table public.categories (
  id          bigint generated always as identity primary key,
  name        text not null unique check (length(btrim(name)) > 0),
  sort_order  integer not null default 100
);

create table public.products (
  id           bigint generated always as identity primary key,
  name         text not null check (length(btrim(name)) > 0),
  match_key    text not null generated always as (public.normalize_item_name(name)) stored,
  category_id  bigint not null references public.categories (id),
  unit         public.stock_unit not null,
  min_level    numeric(14, 3) not null default 0 check (min_level >= 0),
  reorder_qty  numeric(14, 3) check (reorder_qty is null or reorder_qty > 0),
  brand        text,
  erp_code     text,          -- a hint only: Infurnia reuses codes across products
  sheet_size   text,          -- e.g. '1220x2440'
  notes        text,
  is_active    boolean not null default true,
  created_by   uuid default auth.uid() references public.profiles (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint products_match_key_unique unique (match_key)
);

create index products_category_idx on public.products (category_id);
create index products_name_trgm_idx on public.products using gin (match_key extensions.gin_trgm_ops);

-- Text seen in documents that a person confirmed means this product.
create table public.product_aliases (
  id          bigint generated always as identity primary key,
  product_id  bigint not null references public.products (id) on delete cascade,
  alias_text  text not null,
  alias_key   text not null generated always as (public.normalize_item_name(alias_text)) stored,
  created_by  uuid default auth.uid() references public.profiles (id),
  created_at  timestamptz not null default now(),
  constraint product_aliases_key_unique unique (alias_key)
);

create index product_aliases_product_idx on public.product_aliases (product_id);

create table public.suppliers (
  id          bigint generated always as identity primary key,
  name        text not null unique check (length(btrim(name)) > 0),
  phone       text,
  notes       text,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Stock
-- ---------------------------------------------------------------------------

create table public.product_stock (
  product_id  bigint primary key references public.products (id) on delete cascade,
  on_hand     numeric(14, 3) not null default 0,
  updated_at  timestamptz not null default now()
);

comment on table public.product_stock is
  'Cached running total of stock_movements. Written only by the stock functions.';

-- ---------------------------------------------------------------------------
-- Documents and work orders
-- ---------------------------------------------------------------------------

create table public.documents (
  id            uuid primary key default gen_random_uuid(),
  file_name     text not null,
  storage_path  text not null unique,
  sha256        text not null unique,
  parser        text not null,          -- 'infurnia-v1', 'ai-v1', 'manual'
  parse_result  jsonb,
  uploaded_by   uuid not null default auth.uid() references public.profiles (id),
  uploaded_at   timestamptz not null default now()
);

create table public.work_orders (
  id                bigint generated always as identity primary key,
  wo_number         text,                 -- from the document footer, e.g. '138'
  name              text not null check (length(btrim(name)) > 0),
  client_name       text,
  source_timestamp  timestamptz,          -- when the design software produced the file
  document_id       uuid references public.documents (id),
  status            public.work_order_status not null default 'draft',
  shortage_override boolean not null default false,
  created_by        uuid not null default auth.uid() references public.profiles (id),
  created_at        timestamptz not null default now(),
  confirmed_by      uuid references public.profiles (id),
  confirmed_at      timestamptz,
  reversed_by       uuid references public.profiles (id),
  reversed_at       timestamptz,
  reversal_reason   text,
  constraint work_orders_confirmed_fields check (
    (status = 'draft' and confirmed_at is null)
    or (status in ('confirmed', 'reversed') and confirmed_at is not null and confirmed_by is not null)
  ),
  constraint work_orders_reversed_fields check (
    (status <> 'reversed')
    or (reversed_at is not null and reversed_by is not null and length(btrim(coalesce(reversal_reason, ''))) > 0)
  )
);

-- A work order number can only be deducted once at a time.
create unique index work_orders_one_confirmed_per_number
  on public.work_orders (wo_number)
  where status = 'confirmed' and wo_number is not null;

create index work_orders_status_idx on public.work_orders (status, created_at desc);

create table public.work_order_lines (
  id             bigint generated always as identity primary key,
  work_order_id  bigint not null references public.work_orders (id) on delete cascade,
  line_no        integer not null,
  section        text not null,            -- 'Core Materials', 'Edge Bands', ...
  raw_text       text not null,            -- exactly as printed in the document
  raw_quantity   numeric(16, 4),
  raw_unit       text,
  product_id     bigint references public.products (id),
  quantity       numeric(14, 3) check (quantity is null or quantity > 0),  -- in the product's unit
  match_method   text check (match_method in ('alias', 'exact', 'manual', 'created')),
  constraint work_order_lines_matched check ((product_id is null) = (quantity is null))
);

create index work_order_lines_wo_idx on public.work_order_lines (work_order_id);

-- ---------------------------------------------------------------------------
-- Receiving
-- ---------------------------------------------------------------------------

create table public.receipts (
  id           bigint generated always as identity primary key,
  supplier_id  bigint references public.suppliers (id),
  invoice_no   text,
  received_on  date not null default current_date,
  notes        text,
  created_by   uuid not null default auth.uid() references public.profiles (id),
  created_at   timestamptz not null default now()
);

create table public.receipt_lines (
  id          bigint generated always as identity primary key,
  receipt_id  bigint not null references public.receipts (id) on delete cascade,
  product_id  bigint not null references public.products (id),
  quantity    numeric(14, 3) not null check (quantity > 0),
  unit_cost   numeric(14, 2) check (unit_cost is null or unit_cost >= 0)
);

create index receipt_lines_receipt_idx on public.receipt_lines (receipt_id);

-- ---------------------------------------------------------------------------
-- Ledger
-- ---------------------------------------------------------------------------

create table public.stock_movements (
  id             bigint generated always as identity primary key,
  product_id     bigint not null references public.products (id),
  kind           public.movement_kind not null,
  quantity       numeric(14, 3) not null check (quantity <> 0),  -- signed change
  balance_after  numeric(14, 3) not null,
  work_order_id  bigint references public.work_orders (id),
  receipt_id     bigint references public.receipts (id),
  reason         text,
  created_by     uuid not null references public.profiles (id),
  created_at     timestamptz not null default now(),
  constraint stock_movements_reference check (
    case kind
      when 'consumption' then work_order_id is not null and quantity < 0
      when 'reversal'    then work_order_id is not null and quantity > 0
      when 'receipt'     then receipt_id is not null and quantity > 0
      when 'adjustment'  then length(btrim(coalesce(reason, ''))) > 0
      else true
    end
  )
);

create index stock_movements_product_idx on public.stock_movements (product_id, created_at desc);
create index stock_movements_work_order_idx on public.stock_movements (work_order_id) where work_order_id is not null;

-- The ledger is append-only, for everyone including the stock functions.
create function public.forbid_ledger_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'stock_movements is append-only';
end;
$$;

create trigger stock_movements_append_only
  before update or delete on public.stock_movements
  for each row execute function public.forbid_ledger_changes();

-- ---------------------------------------------------------------------------
-- Housekeeping triggers
-- ---------------------------------------------------------------------------

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger products_touch_updated_at
  before update on public.products
  for each row execute function public.touch_updated_at();

-- Every product gets a stock row at zero.
create function public.create_stock_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.product_stock (product_id) values (new.id);
  return new;
end;
$$;

create trigger products_create_stock_row
  after insert on public.products
  for each row execute function public.create_stock_row();

-- Every new login gets a profile. The first one becomes the active owner;
-- everyone after that waits for the owner to approve them.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_first boolean;
begin
  perform pg_advisory_xact_lock(hashtext('profiles_first_owner'));
  select not exists (select 1 from public.profiles) into is_first;

  insert into public.profiles (id, full_name, email, role, is_active)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    case when is_first then 'owner'::public.app_role else 'staff'::public.app_role end,
    is_first
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Read model for screens
-- ---------------------------------------------------------------------------

create view public.product_overview
with (security_invoker = true)
as
select
  p.id,
  p.name,
  p.category_id,
  c.name as category_name,
  c.sort_order as category_sort_order,
  p.unit,
  p.min_level,
  p.reorder_qty,
  p.brand,
  p.erp_code,
  p.sheet_size,
  p.is_active,
  s.on_hand,
  s.updated_at as stock_updated_at,
  case
    when s.on_hand < 0 then 'negative'
    when s.on_hand = 0 then 'out'
    when s.on_hand <= p.min_level then 'low'
    else 'ok'
  end as stock_status,
  -- Suggested order: bring stock back to min level + reorder quantity.
  case
    when s.on_hand <= p.min_level
      then greatest(p.min_level - s.on_hand, 0) + coalesce(p.reorder_qty, p.min_level)
  end as suggested_order_qty
from public.products p
join public.categories c on c.id = p.category_id
join public.product_stock s on s.product_id = p.id;
