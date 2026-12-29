-- Who can see what. Any wrong answer stops the test.
create function pg_temp.expect(what text, got bigint, want bigint) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception '%: got %, expected %', what, got, want; end if;
end $$;
grant usage on schema auth to anon, authenticated;

\set one '00000000-0000-4000-8000-000000000001'
\set two '00000000-0000-4000-8000-000000000002'
\set stranger '00000000-0000-4000-8000-000000000003'

-- Person one adds a shared project, a private one and a Work card.
set role authenticated;
select set_config('request.jwt.claim.sub', :'one', false);
insert into public.cards (title, assignee) values ('Shared', 'both');
insert into public.cards (title, assignee, private_to) values ('Surprise', 'one', :'one');
insert into public.work_cards (title) values ('Work');
select pg_temp.expect('person one sees both projects', (select count(*) from public.cards), 2);
select pg_temp.expect('person one sees the Work card', (select count(*) from public.work_cards), 1);
select pg_temp.expect('person one sees Finance', (select count(*) from public.fin_settings), 1);

-- Person two sees the shared one, not the private one or Work.
select set_config('request.jwt.claim.sub', :'two', false);
select pg_temp.expect('person two sees only the shared project', (select count(*) from public.cards), 1);
select pg_temp.expect('person two never sees Work', (select count(*) from public.work_cards), 0);
select pg_temp.expect('person two sees Finance', (select count(*) from public.fin_settings), 1);

-- Some other login never sees Finance or Work.
select set_config('request.jwt.claim.sub', :'stranger', false);
select pg_temp.expect('a stranger never sees Finance', (select count(*) from public.fin_settings), 0);
select pg_temp.expect('a stranger never sees Work', (select count(*) from public.work_cards), 0);

-- Nobody logged in: no rows, whatever the table.
reset role;
select pg_temp.expect('no rule lets in someone who is not logged in',
  (select count(*) from pg_policies where schemaname in ('public', 'storage') and not (roles = '{authenticated}')), 0);
set role anon;
select pg_temp.expect('nobody logged in sees no project', (select count(*) from public.cards), 0);
reset role;
select pg_temp.expect('the private tables are closed to logins',
  (select count(*) from information_schema.role_table_grants where grantee in ('anon', 'authenticated') and table_schema = 'private'), 0);
select pg_temp.expect('every table has row level security',
  (select count(*) from pg_class c where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity), 0);
