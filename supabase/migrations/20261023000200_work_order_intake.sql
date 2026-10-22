-- Modulr Stock: turning an uploaded work order into a draft for review.

-- ---------------------------------------------------------------------------
-- Private file storage for uploaded work orders (PDF only, 15 MB max).
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('work-orders', 'work-orders', false, 15728640, array['application/pdf'])
on conflict (id) do nothing;

create policy "work order files: team uploads" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'work-orders' and public.is_active_user());

create policy "work order files: team reads" on storage.objects
  for select to authenticated
  using (bucket_id = 'work-orders' and public.is_active_user());

-- Only files no work order points to (a failed upload, a deleted draft).
-- The PDF behind a confirmed work order can never be removed.
create policy "work order files: team removes unused" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'work-orders'
    and public.is_active_user()
    and not exists (select 1 from public.documents d where d.storage_path = name)
  );

-- ---------------------------------------------------------------------------
-- Match document wording to products.
--
-- For each text: an exact match on the product's own name first, then a
-- wording a person confirmed earlier (product_aliases). Up to three similar
-- products are returned as suggestions; they are never applied automatically.
-- Runs as the caller, so row level security applies.
-- ---------------------------------------------------------------------------

create function public.match_lines(p_texts text[])
returns table (idx integer, product_id bigint, method text, candidates jsonb)
language sql
stable
set search_path = ''
as $$
  select
    t.idx::integer,
    coalesce(exact.id, alias.product_id),
    case when exact.id is not null then 'exact' when alias.product_id is not null then 'alias' end,
    coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'unit', c.unit, 'score', round(c.score::numeric, 2))
                       order by c.score desc)
        from (select p.id, p.name, p.unit,
                     extensions.similarity(p.match_key, public.normalize_item_name(t.txt)) as score
                from public.products p
               where p.is_active
               order by score desc, p.name
               limit 3) c
       where c.score >= 0.2
    ), '[]'::jsonb)
  from unnest(p_texts) with ordinality as t(txt, idx)
  left join lateral (
    select p.id from public.products p
     where p.match_key = public.normalize_item_name(t.txt) and p.is_active
  ) exact on true
  left join lateral (
    select a.product_id from public.product_aliases a
      join public.products p on p.id = a.product_id and p.is_active
     where a.alias_key = public.normalize_item_name(t.txt)
  ) alias on true
$$;

-- ---------------------------------------------------------------------------
-- Create the document record, draft work order and its lines in one go.
--
-- p_document:   {"file_name", "storage_path", "sha256", "parser", "parse_result"}
-- p_work_order: {"wo_number", "name", "client_name", "source_timestamp"}
-- p_lines:      [{"line_no", "section", "raw_text", "raw_quantity", "raw_unit",
--                 "product_id", "quantity", "match_method"}, ...]
-- ---------------------------------------------------------------------------

create function public.create_work_order_draft(p_document jsonb, p_work_order jsonb, p_lines jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user        uuid := public.require_active_user();
  v_existing    bigint;
  v_document_id uuid;
  v_work_order  bigint;
begin
  select w.id into v_existing
    from public.documents d
    join public.work_orders w on w.document_id = d.id
   where d.sha256 = p_document ->> 'sha256'
   limit 1;
  if v_existing is not null then
    raise exception 'document_already_uploaded' using detail = v_existing::text;
  end if;

  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'work_order_empty';
  end if;

  insert into public.documents (file_name, storage_path, sha256, parser, parse_result, uploaded_by)
  values (
    p_document ->> 'file_name',
    p_document ->> 'storage_path',
    p_document ->> 'sha256',
    p_document ->> 'parser',
    p_document -> 'parse_result',
    v_user)
  returning id into v_document_id;

  insert into public.work_orders (wo_number, name, client_name, source_timestamp, document_id, created_by)
  values (
    nullif(btrim(p_work_order ->> 'wo_number'), ''),
    coalesce(nullif(btrim(p_work_order ->> 'name'), ''), p_document ->> 'file_name'),
    nullif(btrim(p_work_order ->> 'client_name'), ''),
    (p_work_order ->> 'source_timestamp')::timestamptz,
    v_document_id,
    v_user)
  returning id into v_work_order;

  insert into public.work_order_lines
    (work_order_id, line_no, section, raw_text, raw_quantity, raw_unit, product_id, quantity, match_method)
  select v_work_order, l.line_no, l.section, l.raw_text, l.raw_quantity, l.raw_unit,
         l.product_id, case when l.product_id is null then null else l.quantity end,
         case when l.product_id is null then null else l.match_method end
    from jsonb_to_recordset(p_lines) as l(
      line_no integer, section text, raw_text text, raw_quantity numeric, raw_unit text,
      product_id bigint, quantity numeric, match_method text);

  return v_work_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- Throw away a draft (and its document record, so the same file can be
-- uploaded again). Confirmed work orders are reversed, never deleted.
-- ---------------------------------------------------------------------------

create function public.delete_work_order_draft(p_work_order_id bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_active_user();
  v_wo   public.work_orders;
  v_path text;
begin
  select * into v_wo from public.work_orders where id = p_work_order_id for update;
  if not found then
    raise exception 'work_order_not_found';
  end if;
  if v_wo.status <> 'draft' then
    raise exception 'work_order_not_draft' using detail = v_wo.status::text;
  end if;

  delete from public.work_orders where id = p_work_order_id;  -- lines cascade

  if v_wo.document_id is not null
     and not exists (select 1 from public.work_orders where document_id = v_wo.document_id) then
    delete from public.documents where id = v_wo.document_id returning storage_path into v_path;
  end if;

  return v_path;  -- the caller removes the stored file
end;
$$;

revoke execute on function
  public.match_lines(text[]),
  public.create_work_order_draft(jsonb, jsonb, jsonb),
  public.delete_work_order_draft(bigint)
from public, anon;

grant execute on function
  public.match_lines(text[]),
  public.create_work_order_draft(jsonb, jsonb, jsonb),
  public.delete_work_order_draft(bigint)
to authenticated;
