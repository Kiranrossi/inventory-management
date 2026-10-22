-- Modulr Stock: row level security.
--
-- Nobody who is signed out can read anything. Signed-in users must also be
-- approved (profiles.is_active) before they can see or change data.
-- Stock figures, the ledger and receipts have no write policies at all: they
-- change only through the functions in the previous migration.

alter table public.profiles          enable row level security;
alter table public.categories        enable row level security;
alter table public.products          enable row level security;
alter table public.product_aliases   enable row level security;
alter table public.suppliers         enable row level security;
alter table public.product_stock     enable row level security;
alter table public.documents         enable row level security;
alter table public.work_orders       enable row level security;
alter table public.work_order_lines  enable row level security;
alter table public.receipts          enable row level security;
alter table public.receipt_lines     enable row level security;
alter table public.stock_movements   enable row level security;

-- Profiles: team members see each other; a pending user sees only themselves.
-- Role and access changes go through set_member_access().
create policy "profiles: read" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_active_user());

-- Categories: everyone reads, owner manages.
create policy "categories: read" on public.categories
  for select to authenticated using (public.is_active_user());
create policy "categories: owner writes" on public.categories
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- Products: everyone reads; staff may add a product found in a work order;
-- only the owner edits. Products are deactivated, never deleted.
create policy "products: read" on public.products
  for select to authenticated using (public.is_active_user());
create policy "products: team adds" on public.products
  for insert to authenticated
  with check (public.is_active_user() and created_by = auth.uid());
create policy "products: owner edits" on public.products
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

-- Aliases: added automatically on confirmation; the owner can remove wrong ones.
create policy "aliases: read" on public.product_aliases
  for select to authenticated using (public.is_active_user());
create policy "aliases: owner removes" on public.product_aliases
  for delete to authenticated using (public.is_owner());

-- Suppliers: everyone reads and adds, owner edits and removes.
create policy "suppliers: read" on public.suppliers
  for select to authenticated using (public.is_active_user());
create policy "suppliers: team adds" on public.suppliers
  for insert to authenticated with check (public.is_active_user());
create policy "suppliers: owner edits" on public.suppliers
  for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "suppliers: owner removes" on public.suppliers
  for delete to authenticated using (public.is_owner());

-- Stock, ledger, receipts: read-only for the team.
create policy "stock: read" on public.product_stock
  for select to authenticated using (public.is_active_user());
create policy "movements: read" on public.stock_movements
  for select to authenticated using (public.is_active_user());
create policy "receipts: read" on public.receipts
  for select to authenticated using (public.is_active_user());
create policy "receipt lines: read" on public.receipt_lines
  for select to authenticated using (public.is_active_user());

-- Documents: the team uploads; nobody edits an uploaded document.
create policy "documents: read" on public.documents
  for select to authenticated using (public.is_active_user());
create policy "documents: team uploads" on public.documents
  for insert to authenticated
  with check (public.is_active_user() and uploaded_by = auth.uid());

-- Work orders: the team creates and edits drafts. Confirming and reversing
-- happen only through confirm_work_order() / reverse_work_order().
create policy "work orders: read" on public.work_orders
  for select to authenticated using (public.is_active_user());
create policy "work orders: team creates drafts" on public.work_orders
  for insert to authenticated
  with check (public.is_active_user() and status = 'draft' and created_by = auth.uid());
create policy "work orders: team edits drafts" on public.work_orders
  for update to authenticated
  using (public.is_active_user() and status = 'draft')
  with check (public.is_active_user() and status = 'draft');
create policy "work orders: team deletes drafts" on public.work_orders
  for delete to authenticated
  using (public.is_active_user() and status = 'draft');

create policy "work order lines: read" on public.work_order_lines
  for select to authenticated using (public.is_active_user());
create policy "work order lines: team edits drafts" on public.work_order_lines
  for all to authenticated
  using (public.is_active_user() and exists (
    select 1 from public.work_orders w where w.id = work_order_id and w.status = 'draft'))
  with check (public.is_active_user() and exists (
    select 1 from public.work_orders w where w.id = work_order_id and w.status = 'draft'));

-- A draft edit may only change the descriptive columns. (A column-level revoke
-- would not override Supabase's table-level grant, so revoke and re-grant.)
revoke update on public.work_orders from authenticated;
grant update (wo_number, name, client_name, source_timestamp, document_id)
  on public.work_orders to authenticated;

-- Signed-out visitors get nothing, even if a policy is added by mistake later.
revoke all on all tables in schema public from anon;
