-- Modulr Stock: work orders typed in by hand.
--
-- A draft may now start with no items (a scan or an unreadable layout: the
-- PDF is kept and the items are added by hand), or with no PDF at all.
-- Confirming still requires at least one item (confirm_work_order).

create or replace function public.create_work_order_draft(p_document jsonb, p_work_order jsonb, p_lines jsonb)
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
  if p_document is not null then
    select w.id into v_existing
      from public.documents d
      join public.work_orders w on w.document_id = d.id
     where d.sha256 = p_document ->> 'sha256'
     limit 1;
    if v_existing is not null then
      raise exception 'document_already_uploaded' using detail = v_existing::text;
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
  end if;

  if length(btrim(coalesce(p_work_order ->> 'name', p_document ->> 'file_name', ''))) = 0 then
    raise exception 'work_order_name_required';
  end if;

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
    from jsonb_to_recordset(coalesce(p_lines, '[]'::jsonb)) as l(
      line_no integer, section text, raw_text text, raw_quantity numeric, raw_unit text,
      product_id bigint, quantity numeric, match_method text);

  return v_work_order;
end;
$$;

revoke execute on function public.create_work_order_draft(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.create_work_order_draft(jsonb, jsonb, jsonb) to authenticated;
