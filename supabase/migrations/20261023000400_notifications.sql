-- Modulr Stock: record of low-stock emails.
--
-- The daily job emails the owners when a product newly runs low (and a
-- reminder after a week if things are still low). This log is how it knows
-- what it already sent. Written only by the server with the secret key.

create table public.notification_log (
  id           bigint generated always as identity primary key,
  kind         text not null check (kind in ('low_stock_digest', 'test')),
  sent_at      timestamptz not null default now(),
  recipients   text[] not null,
  product_ids  bigint[] not null default '{}',
  error        text
);

create index notification_log_kind_idx on public.notification_log (kind, sent_at desc);

alter table public.notification_log enable row level security;

create policy "notifications: owner reads" on public.notification_log
  for select to authenticated using (public.is_owner());

revoke all on public.notification_log from anon;
revoke insert, update, delete on public.notification_log from authenticated;
