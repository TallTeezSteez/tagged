// What a plain Postgres needs before the app's own tables go in: the three roles the row rules name, the logins,
// a place for server secrets, the list of stored files, and the change counters behind live updates.
// Safe to run again. The names (auth.uid(), storage.objects, vault…) are the ones the app's SQL already uses.
export const BASE_SQL = `
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
do $$ begin
  if not pg_has_role(current_user, 'authenticated', 'SET') then execute format('grant anon, authenticated, service_role to %I with set true, inherit false', current_user); end if;
end $$;

create schema if not exists extensions;
create schema if not exists auth;
create schema if not exists storage;
create schema if not exists vault;
create schema if not exists cron;
create schema if not exists net;
create schema if not exists backend;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;

revoke all on schema vault, cron, net, backend from public;
grant usage on schema auth, extensions, storage to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  encrypted_password text,
  raw_user_meta_data jsonb not null default '{}',
  raw_app_meta_data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_sign_in_at timestamptz
);
create unique index if not exists users_email on auth.users (lower(email));

create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
create or replace function auth.email() returns text language sql stable as $$ select auth.jwt() ->> 'email' $$;

create table if not exists storage.buckets (id text primary key, name text, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets(id),
  name text not null,
  owner uuid,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated, service_role;
grant select on storage.buckets to authenticated, service_role;
create or replace function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n, '/'))[1:cardinality(string_to_array(n, '/')) - 1] $$;

create table if not exists vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text not null, description text, created_at timestamptz not null default now());
create or replace view vault.decrypted_secrets as select id, name, description, secret as decrypted_secret, created_at from vault.secrets;
create or replace function vault.create_secret(new_secret text, new_name text default null, new_description text default '') returns uuid language sql as $$ insert into vault.secrets (name, secret, description) values (new_name, new_secret, new_description) returning id $$;

-- Timed jobs and web calls are the server's work now; these only let older functions that name them still load.
create or replace function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$ select 0::bigint $$;
create or replace function cron.unschedule(job_name text) returns boolean language sql as $$ select true $$;
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ select 0::bigint $$;

create table if not exists backend.secrets (name text primary key, value text not null);
create table if not exists backend.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), used_at timestamptz not null default now());
create table if not exists backend.refresh_tokens (token_hash text primary key, session_id uuid not null references backend.sessions(id) on delete cascade, parent text, created_at timestamptz not null default now(), revoked_at timestamptz);
create index if not exists refresh_tokens_session on backend.refresh_tokens (session_id);
create table if not exists backend.tries (key text primary key, n int not null, until timestamptz not null);
create table if not exists backend.changes (tbl text primary key, n bigint not null);
create table if not exists backend.jobs (name text primary key, ran_for text, busy_until timestamptz not null default '-infinity');
create table if not exists backend.move (id boolean primary key default true check (id), open boolean not null default false, state jsonb not null default '{}');
insert into backend.move default values on conflict do nothing;

-- Each statement that changes a table notes its name; publish() counts them up at the very end of the request.
create or replace function backend.touched() returns trigger language plpgsql as $$
declare was text := coalesce(current_setting('backend.touched', true), '');
begin
  if position(',' || tg_table_name || ',' in was) = 0 then
    perform set_config('backend.touched', case when was = '' then ',' else was end || tg_table_name || ',', true);
  end if;
  return null;
end $$;
create or replace function backend.publish() returns text[] language plpgsql security definer set search_path to '' as $$
declare names text[] := array(select distinct x from unnest(string_to_array(coalesce(current_setting('backend.touched', true), ''), ',')) x where x <> '' order by x);
begin
  insert into backend.changes (tbl, n) select unnest(names), 1 on conflict (tbl) do update set n = backend.changes.n + 1;
  return names;
end $$;
-- Whose rows a person may see can hang on another table (a step on its project). watch() reads that from the row rules, and
-- version() adds those tables' counters in, so a list the browser kept is only shown again when nothing behind it moved.
create table if not exists backend.depends (tbl text not null, on_tbl text not null, primary key (tbl, on_tbl));
create or replace function backend.version(t text) returns bigint language sql stable security definer set search_path to '' as $$
  select coalesce(sum(n), 0)::bigint from backend.changes c where c.tbl = t or c.tbl in (select on_tbl from backend.depends d where d.tbl = t)
$$;
create or replace function backend.watch() returns void language plpgsql as $$
declare t text;
begin
  delete from backend.depends;
  insert into backend.depends
    with rule as (select distinct tablename::text as tbl, w from pg_policies, regexp_split_to_table(coalesce(qual, ''), '\\W+') w where schemaname = 'public' and cmd in ('ALL', 'SELECT')),
    fn as (select distinct proname::text as name, w from pg_proc, regexp_split_to_table(prosrc, '\\W+') w where pronamespace = 'public'::regnamespace),
    said as (select tbl, w from rule union select r.tbl, f.w from rule r join fn f on f.name = r.w union select r.tbl, g.w from rule r join fn f on f.name = r.w join fn g on g.name = f.w)
    select s.tbl, c.relname from said s join pg_class c on c.relname = s.w and c.relnamespace = 'public'::regnamespace and c.relkind = 'r' where c.relname <> s.tbl;
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    execute format('drop trigger if exists zz_backend_touched on public.%I', t);
    execute format('create trigger zz_backend_touched after insert or update or delete on public.%I for each statement execute function backend.touched()', t);
  end loop;
end $$;
revoke all on all functions in schema backend from public;
grant usage on schema backend to anon, authenticated, service_role;
grant execute on function backend.touched(), backend.publish(), backend.version(text) to anon, authenticated, service_role;
`;
