-- Test-only stand-in for the parts of Supabase the migrations rely on, so they
-- can run against a plain local Postgres. Never run this against Supabase.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end
$$;

create schema if not exists extensions;
create schema if not exists auth;

create table auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text not null unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);

-- Same contract as Supabase's auth.uid(): the "sub" claim of the request JWT.
create function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

-- Supabase Storage keeps file records in these tables (simplified).
create schema if not exists storage;

create table storage.buckets (
  id                 text primary key,
  name               text not null,
  public             boolean default false,
  file_size_limit    bigint,
  allowed_mime_types text[]
);

create table storage.objects (
  id        uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name      text,
  owner     uuid
);
alter table storage.objects enable row level security;

grant usage on schema public, auth, extensions, storage to anon, authenticated, service_role;
grant all on storage.objects to authenticated;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Supabase grants everything on new public objects to these roles and relies
-- on row level security; reproduce that so the access rules are really tested.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
