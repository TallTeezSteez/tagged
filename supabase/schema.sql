-- Tagged: the whole database, in one file. For a new, empty Supabase project.
--
-- 1. In Supabase, make the two logins first: Authentication > Users > Add user (twice).
-- 2. Change the four lines marked EDIT below.
-- 3. Paste this whole file into SQL Editor and press Run. Do it once.
--
-- Later changes come as numbered files in supabase/migrations. Run those on top, in order.

set check_function_bodies = false;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create schema if not exists private;

-- Person one's login id (the owner: this login also gets the Work board).
create function public.person_one_id() returns uuid language sql immutable set search_path to '' as $$
  select '00000000-0000-4000-8000-000000000001'::uuid; -- EDIT: the id from Authentication > Users
$$;

-- Person two's login id.
create function public.person_two_id() returns uuid language sql immutable set search_path to '' as $$
  select '00000000-0000-4000-8000-000000000002'::uuid; -- EDIT: the id from Authentication > Users
$$;

-- Where your Tagged lives (reminders and the daily alert are sent from there).
create function public.app_url() returns text language sql immutable set search_path to '' as $$
  select 'https://your-tagged.vercel.app'; -- EDIT: your address, with no slash at the end
$$;

-- The time zone days and reminders go by.
create function public.home_time_zone() returns text language sql immutable set search_path to '' as $$
  select 'America/Denver'; -- EDIT: your time zone
$$;

CREATE TYPE public.assignee AS ENUM (
    'one',
    'two',
    'both'
);

CREATE TYPE public.card_priority AS ENUM (
    'high',
    'medium',
    'low'
);

CREATE TYPE public.card_status AS ENUM (
    'someday',
    'todo',
    'doing',
    'on_hold',
    'done'
);

CREATE TYPE public.interval_unit AS ENUM (
    'days',
    'weeks',
    'months',
    'years'
);

CREATE TYPE public.maintenance_category AS ENUM (
    'house',
    'vehicle',
    'pet',
    'other'
);

CREATE TYPE public.parts_kind AS ENUM (
    'auto_ship',
    'order',
    'none'
);

CREATE TYPE public.person AS ENUM (
    'one',
    'two'
);

CREATE FUNCTION public.ai_key_for(p_user uuid, p_provider text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select key from private.ai_keys where user_id = p_user and provider = p_provider;
$$;

CREATE FUNCTION public.ai_key_save(p_provider text, p_key text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if auth.uid() is null then raise exception 'log in first'; end if;
  if coalesce(trim(p_key), '') = '' then
    delete from private.ai_keys where user_id = auth.uid() and provider = p_provider;
  else
    insert into private.ai_keys (user_id, provider, key) values (auth.uid(), p_provider, left(trim(p_key), 500))
      on conflict (user_id, provider) do update set key = excluded.key, saved_at = now();
  end if;
end;
$$;

CREATE FUNCTION public.ai_key_saved(p_provider text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (select 1 from private.ai_keys where user_id = auth.uid() and provider = p_provider);
$$;

CREATE FUNCTION public.auto_archive_after_setting_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  perform public.auto_archive_cards();
  return null;
end;
$$;

CREATE FUNCTION public.auto_archive_cards() RETURNS void
    LANGUAGE sql
    SET search_path TO ''
    AS $$
  update public.cards
  set archived_at = now()
  where status = 'done'
    and archived_at is null
    and completed_at <= now() - make_interval(days => (
      select auto_archive_days from public.app_settings
    ));
$$;

CREATE FUNCTION public.calendar_feed_events(feed_token text) RETURNS TABLE(kind text, id uuid, title text, day date, details text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if feed_token is null or not exists (
    select 1 from private.settings
    where key = 'calendar_token' and value = feed_token
  ) then
    raise exception 'invalid calendar token' using errcode = '28000';
  end if;

  return query
    select 'card'::text, c.id, c.title, c.due_date, coalesce(f.name, '')
    from public.cards c
    left join public.folders f on f.id = c.folder_id
    where c.due_date is not null
      and c.archived_at is null
      and c.status <> 'done'
      and c.private_to is null
    union all
    select 'maintenance'::text, m.id, m.title, m.next_due,
      initcap(m.category::text) || ' · every ' || m.interval_count || ' ' ||
      case when m.interval_count = 1 then rtrim(m.interval_unit::text, 's')
           else m.interval_unit::text end
    from public.maintenance_items m;
end;
$$;

CREATE TABLE public.events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    all_day boolean DEFAULT false NOT NULL,
    start_date date,
    end_date date,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    location text DEFAULT ''::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT events_check CHECK (
CASE
    WHEN all_day THEN ((start_date IS NOT NULL) AND (end_date > start_date) AND (starts_at IS NULL) AND (ends_at IS NULL))
    ELSE ((starts_at IS NOT NULL) AND (ends_at >= starts_at) AND (start_date IS NULL) AND (end_date IS NULL))
END),
    CONSTRAINT events_title_check CHECK ((length(TRIM(BOTH FROM title)) > 0))
);

CREATE FUNCTION public.calendar_feed_tagged_events(feed_token text) RETURNS SETOF public.events
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if feed_token is null or not exists (
    select 1 from private.settings
    where key = 'calendar_token' and value = feed_token
  ) then
    raise exception 'invalid calendar token' using errcode = '28000';
  end if;
  return query select * from public.events;
end;
$$;

CREATE FUNCTION public.calendar_feed_token() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select value from private.settings where key = 'calendar_token';
$$;

CREATE FUNCTION public.can_see_card(p_card_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select p_card_id is null or not exists (
    select 1 from public.cards c
    where c.id = p_card_id and c.private_to is not null and c.private_to <> (select auth.uid())
  );
$$;

CREATE FUNCTION public.can_see_item(p_item_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select p_item_id is null or public.can_see_card((select i.card_id from public.checklist_items i where i.id = p_item_id));
$$;

CREATE FUNCTION public.can_use_board(p_board_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1 from public.boards b
    where b.id = p_board_id
      and (b.owner_id = (select auth.uid()) or b.shared)
  );
$$;

CREATE FUNCTION public.capture_inbox(capture_key text, p_title text, p_note text DEFAULT ''::text, p_url text DEFAULT NULL::text, p_source text DEFAULT 'iphone'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  owner uuid;
  new_id uuid;
begin
  select user_id into owner from private.capture_tokens
    where capture_key is not null and token = capture_key;
  if owner is null then
    raise exception 'invalid capture key' using errcode = '28000';
  end if;
  insert into public.inbox_items (title, note, url, source, sent_by)
    values (
      left(coalesce(nullif(trim(p_title), ''), nullif(trim(p_url), ''), 'Untitled'), 500),
      left(coalesce(p_note, ''), 5000),
      case when trim(coalesce(p_url, '')) ~* '^https?://' then left(trim(p_url), 2000) end,
      case when p_source in ('app', 'iphone', 'brave', 'email', 'receipt', 'drift', 'updraft', 'ai', 'voice') then p_source else 'iphone' end,
      owner
    )
    returning id into new_id;
  return new_id;
end;
$$;

CREATE FUNCTION public.capture_token() RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  t text;
begin
  if auth.uid() is null then
    raise exception 'not logged in' using errcode = '28000';
  end if;
  insert into private.capture_tokens (user_id) values (auth.uid())
    on conflict (user_id) do nothing;
  select token into t from private.capture_tokens where user_id = auth.uid();
  return t;
end;
$$;

CREATE FUNCTION public.capture_work_inbox(capture_key text, p_title text, p_note text DEFAULT ''::text, p_url text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  owner uuid;
  new_id uuid;
begin
  select user_id into owner from private.capture_tokens
    where capture_key is not null and token = capture_key;
  -- Person one's login; the Work Inbox is theirs alone.
  if owner is null or owner <> public.person_one_id() then
    raise exception 'invalid capture key' using errcode = '28000';
  end if;
  insert into public.work_inbox (title, note, link)
    values (
      left(coalesce(nullif(trim(p_title), ''), nullif(trim(p_url), ''), 'Untitled'), 500),
      left(coalesce(p_note, ''), 5000),
      case when trim(coalesce(p_url, '')) ~* '^https://' then left(trim(p_url), 2000) end
    )
    returning id into new_id;
  return new_id;
end;
$$;

CREATE FUNCTION public.card_area_categories() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if new.folder_id is not null and (tg_op = 'INSERT' or new.folder_id is distinct from old.folder_id) then
    insert into public.card_categories (card_id, category_id)
      select new.id, c.id
      from public.folders f
      join public.categories c on c.id = any (f.category_ids)
      where f.id = new.folder_id
    on conflict do nothing;
  end if;
  return new;
end;
$$;

CREATE FUNCTION public.fin_savings_add(p_id uuid, p_amount numeric, p_by text) RETURNS numeric
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare
  v numeric;
begin
  update public.fin_savings set balance = balance + p_amount, updated_at = now() where id = p_id returning balance into v;
  if v is null then
    return null;
  end if;
  insert into public.fin_balance_log (savings_id, account, balance, noted_by)
  values (p_id, 'savings', v, case when p_by in ('one', 'two') then p_by else null end);
  return v;
end $$;

CREATE FUNCTION public.fin_touch() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end $$;

CREATE FUNCTION public.finance_check_pin(p_pin text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  r private.finance_pins;
begin
  if not public.is_finance_member() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into r from private.finance_pins where user_id = auth.uid();
  if not found then
    return 'ok';
  end if;
  if r.locked_until is not null and r.locked_until > now() then
    return 'locked';
  end if;
  if p_pin is not null and extensions.crypt(p_pin, r.pin_hash) = r.pin_hash then
    update private.finance_pins set failed = 0, locked_until = null where user_id = auth.uid();
    return 'ok';
  end if;
  update private.finance_pins set failed = failed + 1,
    locked_until = case when failed + 1 >= 5 then now() + interval '5 minutes' else null end
  where user_id = auth.uid();
  return case when r.failed + 1 >= 5 then 'locked' else 'wrong' end;
end;
$$;

CREATE FUNCTION public.finance_clear_pin(p_pin text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if public.finance_check_pin(p_pin) <> 'ok' then
    return false;
  end if;
  delete from private.finance_pins where user_id = auth.uid();
  return true;
end;
$$;

CREATE FUNCTION public.finance_has_pin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select public.is_finance_member() and exists (select 1 from private.finance_pins where user_id = auth.uid());
$$;

CREATE FUNCTION public.finance_set_pin(p_pin text, p_old text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $_$
declare
  r private.finance_pins;
begin
  if not public.is_finance_member() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'The PIN has to be 4 numbers' using errcode = '22023';
  end if;
  select * into r from private.finance_pins where user_id = auth.uid();
  if found then
    if r.locked_until is not null and r.locked_until > now() then
      return false;
    end if;
    if p_old is null or extensions.crypt(p_old, r.pin_hash) <> r.pin_hash then
      update private.finance_pins set failed = failed + 1,
        locked_until = case when failed + 1 >= 5 then now() + interval '5 minutes' else null end
      where user_id = auth.uid();
      return false;
    end if;
  end if;
  insert into private.finance_pins (user_id, pin_hash)
  values (auth.uid(), extensions.crypt(p_pin, extensions.gen_salt('bf')))
  on conflict (user_id) do update set pin_hash = excluded.pin_hash, failed = 0, locked_until = null, updated_at = now();
  return true;
end;
$_$;

CREATE FUNCTION public.finance_storage_usage() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  r jsonb;
begin
  if not public.is_finance_member() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'receipts', coalesce(sum(case when name like 'receipts/%' then (metadata ->> 'size')::bigint end), 0),
    'other', coalesce(sum(case when name not like 'receipts/%' then (metadata ->> 'size')::bigint end), 0)
  ) into r
  from storage.objects
  where bucket_id = 'photos';
  return r;
end;
$$;

CREATE FUNCTION public.finance_sync_ok(p_token text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (select 1 from private.finance_sync where token = p_token and length(p_token) >= 32);
$$;

CREATE FUNCTION public.finance_sync_token(p_reset boolean DEFAULT false) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  t text;
begin
  if not public.is_finance_member() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_reset then
    delete from private.finance_sync;
  end if;
  insert into private.finance_sync (id) values (1) on conflict (id) do nothing;
  select token into t from private.finance_sync where id = 1;
  return t;
end;
$$;

CREATE FUNCTION public.google_connections() RETURNS TABLE(owner public.person, email text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select owner, email from public.google_accounts order by owner;
$$;

CREATE FUNCTION public.is_finance_member() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select coalesce(auth.uid() in (
    public.person_one_id(),
    public.person_two_id()
  ), false);
$$;

CREATE FUNCTION public.is_owner() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO ''
    AS $$
  select coalesce(auth.uid() = public.person_one_id(), false);
$$;

CREATE FUNCTION public.key_owner(capture_key text) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select user_id from private.capture_tokens where capture_key is not null and token = capture_key;
$$;

CREATE FUNCTION public.log_attachment_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if tg_op = 'DELETE' then
    if old.card_id is not null and exists (select 1 from public.cards where id = old.card_id) then
      perform public.log_card_activity(
        old.card_id, auth.uid(), 'file_removed', jsonb_build_object('name', old.name)
      );
    end if;
    return old;
  end if;

  if new.card_id is not null then
    perform public.log_card_activity(
      new.card_id, auth.uid(), 'file_added', jsonb_build_object('name', new.name)
    );
  end if;
  return new;
end;
$$;

CREATE FUNCTION public.log_card_activity(p_card_id uuid, p_actor uuid, p_action text, p_details jsonb, p_mergeable boolean DEFAULT false, p_merge_key text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if p_mergeable then
    update public.card_activity
    set details = p_details, updated_at = now()
    where card_id = p_card_id
      and action = p_action
      and actor is not distinct from p_actor
      and (details ->> '_key') is not distinct from p_merge_key
      and updated_at > now() - interval '10 minutes';
    if found then
      return;
    end if;
  end if;

  insert into public.card_activity (card_id, actor, action, details)
  values (
    p_card_id,
    p_actor,
    p_action,
    case
      when p_merge_key is not null then p_details || jsonb_build_object('_key', p_merge_key)
      else p_details
    end
  );
end;
$$;

CREATE FUNCTION public.log_card_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  old_folder text;
  new_folder text;
begin
  if tg_op = 'INSERT' then
    perform public.log_card_activity(new.id, auth.uid(), 'created', '{}'::jsonb);
    return new;
  end if;

  if new.title is distinct from old.title then
    perform public.log_card_activity(
      new.id, auth.uid(), 'renamed', jsonb_build_object('title', new.title), true
    );
  end if;

  if new.notes is distinct from old.notes then
    perform public.log_card_activity(new.id, auth.uid(), 'notes_edited', '{}'::jsonb, true);
  end if;

  if new.status is distinct from old.status then
    perform public.log_card_activity(
      new.id, auth.uid(), 'status_changed',
      jsonb_build_object('from', old.status, 'to', new.status)
    );
  end if;

  if new.due_date is distinct from old.due_date then
    perform public.log_card_activity(
      new.id, auth.uid(), 'due_date_changed',
      jsonb_build_object('from', old.due_date, 'to', new.due_date)
    );
  end if;

  if new.assignee is distinct from old.assignee then
    perform public.log_card_activity(
      new.id, auth.uid(), 'assignee_changed',
      jsonb_build_object('from', old.assignee, 'to', new.assignee)
    );
  end if;

  if new.priority is distinct from old.priority then
    perform public.log_card_activity(
      new.id, auth.uid(), 'priority_changed',
      jsonb_build_object('from', old.priority, 'to', new.priority)
    );
  end if;

  if new.folder_id is distinct from old.folder_id then
    select name into old_folder from public.folders where id = old.folder_id;
    select name into new_folder from public.folders where id = new.folder_id;
    perform public.log_card_activity(
      new.id, auth.uid(), 'folder_changed',
      jsonb_build_object('from', old_folder, 'to', new_folder)
    );
  end if;

  if new.obsidian_url is distinct from old.obsidian_url then
    perform public.log_card_activity(
      new.id, auth.uid(), 'obsidian_changed',
      jsonb_build_object('had', old.obsidian_url is not null, 'has', new.obsidian_url is not null)
    );
  end if;

  if new.drive_url is distinct from old.drive_url then
    perform public.log_card_activity(
      new.id, auth.uid(), 'drive_changed',
      jsonb_build_object('had', old.drive_url is not null, 'has', new.drive_url is not null)
    );
  end if;

  if new.archived_at is distinct from old.archived_at then
    if new.archived_at is not null and old.archived_at is null then
      perform public.log_card_activity(
        new.id, auth.uid(), 'archived', jsonb_build_object('automatic', auth.uid() is null)
      );
    elsif new.archived_at is null and old.archived_at is not null then
      perform public.log_card_activity(new.id, auth.uid(), 'restored', '{}'::jsonb);
    end if;
  end if;

  return new;
end;
$$;

CREATE FUNCTION public.log_checklist_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if tg_op = 'DELETE' then
    if old.parent_id is null and exists (select 1 from public.cards where id = old.card_id) then
      perform public.log_card_activity(
        old.card_id, auth.uid(), 'step_deleted', jsonb_build_object('title', old.title)
      );
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.parent_id is null then
      perform public.log_card_activity(
        new.card_id, auth.uid(), 'step_added', jsonb_build_object('title', new.title)
      );
    end if;
    return new;
  end if;

  -- UPDATE, steps only. Position-only changes (dragging to reorder) aren't logged.
  if new.parent_id is null then
    if new.done is distinct from old.done then
      perform public.log_card_activity(
        new.card_id, auth.uid(),
        case when new.done then 'step_checked' else 'step_unchecked' end,
        jsonb_build_object('title', new.title)
      );
    end if;
    if new.title is distinct from old.title then
      perform public.log_card_activity(
        new.card_id, auth.uid(), 'step_renamed', jsonb_build_object('title', new.title),
        true, new.id::text
      );
    end if;
  end if;
  return new;
end;
$$;

CREATE FUNCTION public.log_photo_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if tg_op = 'DELETE' then
    if old.card_id is not null and exists (select 1 from public.cards where id = old.card_id) then
      perform public.log_card_activity(old.card_id, auth.uid(), 'photo_removed', '{}'::jsonb);
    end if;
    return old;
  end if;

  if new.card_id is not null then
    perform public.log_card_activity(new.card_id, auth.uid(), 'photo_added', '{}'::jsonb);
  end if;
  return new;
end;
$$;

CREATE FUNCTION public.log_shopping_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.cards where id = old.card_id) then
      perform public.log_card_activity(
        old.card_id, auth.uid(), 'shopping_removed', jsonb_build_object('title', old.title)
      );
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    perform public.log_card_activity(
      new.card_id, auth.uid(), 'shopping_added', jsonb_build_object('title', new.title)
    );
    return new;
  end if;

  if new.bought is distinct from old.bought then
    perform public.log_card_activity(
      new.card_id, auth.uid(),
      case when new.bought then 'shopping_checked' else 'shopping_unchecked' end,
      jsonb_build_object('title', new.title)
    );
  end if;
  return new;
end;
$$;

CREATE FUNCTION public.notify_secret_ok(p_secret text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'notify_secret' and p_secret is not null and decrypted_secret = p_secret
  );
$$;

CREATE FUNCTION public.notify_tick() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  secret text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'notify_secret';
  if secret is null then
    secret := replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text, '-', '');
    perform vault.create_secret(secret, 'notify_secret', 'Tagged: /api/notify shared secret');
  end if;
  perform net.http_post(
    url := public.app_url() || '/api/notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', secret),
    body := '{}'::jsonb
  );
end;
$$;

CREATE FUNCTION public.private_expense_stubs() RETURNS TABLE(id uuid, amount numeric, spent_on date, paid_by text, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select e.id, e.amount, e.spent_on, e.paid_by, e.created_at
  from public.expenses e
  join public.cards c on c.id = e.card_id
  where (select public.is_finance_member())
    and c.private_to is not null
    and c.private_to <> (select auth.uid());
$$;

CREATE FUNCTION public.push_keys() RETURNS TABLE(public_key text, private_key text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select
    (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_public'),
    (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_private');
$$;

CREATE FUNCTION public.push_keys_save(p_public text, p_private text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if exists (select 1 from vault.secrets where name in ('vapid_public', 'vapid_private')) then
    return;
  end if;
  perform vault.create_secret(p_private, 'vapid_private', 'Tagged: web push private key');
  perform vault.create_secret(p_public, 'vapid_public', 'Tagged: web push public key');
exception when unique_violation then
  return;
end;
$$;

CREATE FUNCTION public.reminder_tick() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  secret text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'notify_secret';
  if secret is null then
    return; -- notify_tick makes it on its first run.
  end if;
  perform net.http_post(
    url := public.app_url() || '/api/notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', secret),
    body := '{"kind":"reminders"}'::jsonb
  );
end;
$$;

CREATE FUNCTION public.reminders_feed(capture_key text, p_days integer DEFAULT 14) RETURNS TABLE(kind text, id uuid, title text, due date, notes text, person text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  owner uuid;
  who text;
  horizon date;
begin
  select user_id into owner from private.capture_tokens
    where capture_key is not null and token = capture_key;
  if owner is null then
    raise exception 'invalid capture key' using errcode = '28000';
  end if;
  who := case when owner = public.person_one_id() then 'one' else 'two' end;
  horizon := (now() at time zone public.home_time_zone())::date + least(greatest(coalesce(p_days, 14), 0), 90);

  return query
    select 'project'::text, c.id, c.title, c.due_date, left(c.notes, 500), coalesce(c.assignee::text, 'none')
    from public.cards c
    where c.archived_at is null
      and c.status::text in ('todo', 'doing', 'on_hold', 'someday')
      and c.due_date is not null
      and c.due_date <= horizon
      and (c.assignee is null or c.assignee::text in (who, 'both'))
      and (c.private_to is null or c.private_to = owner)
    union all
    select 'maintenance'::text, m.id, m.title, m.next_due, left(m.notes, 500), 'both'
    from public.maintenance_items m
    where m.next_due <= horizon
    order by 4, 3;
end;
$$;

CREATE FUNCTION public.reset_calendar_feed_token() RETURNS text
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO ''
    AS $$
  update private.settings
  set value = encode(extensions.gen_random_bytes(32), 'hex')
  where key = 'calendar_token'
  returning value;
$$;

CREATE FUNCTION public.reset_capture_token() RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  t text;
begin
  if auth.uid() is null then
    raise exception 'not logged in' using errcode = '28000';
  end if;
  insert into private.capture_tokens (user_id, token)
    values (auth.uid(), encode(extensions.gen_random_bytes(24), 'hex'))
    on conflict (user_id) do update set token = excluded.token
    returning token into t;
  return t;
end;
$$;

CREATE FUNCTION public.set_card_timestamps() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at = now();
  if new.status = 'done' then
    if tg_op = 'INSERT' or old.status <> 'done' then
      new.completed_at = now();
    elsif old.archived_at is not null and new.archived_at is null then
      new.completed_at = now();
    end if;
  else
    new.completed_at = null;
  end if;
  return new;
end;
$$;

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;

CREATE FUNCTION public.unlink_deleted_pet() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  update public.maintenance_items
  set pet_ids = array_remove(pet_ids, old.id)
  where old.id = any (pet_ids);
  return old;
end;
$$;

CREATE FUNCTION public.unlink_deleted_vehicle() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  update public.maintenance_items
  set vehicle_ids = array_remove(vehicle_ids, old.id)
  where old.id = any (vehicle_ids);
  return old;
end;
$$;

CREATE FUNCTION public.work_auto_archive_cards() RETURNS void
    LANGUAGE sql
    SET search_path TO ''
    AS $$
  update public.work_cards
  set archived_at = now()
  where status = 'done'
    and archived_at is null
    and completed_at <= now() - make_interval(days => (
      select auto_archive_days from public.app_settings
    ));
$$;

CREATE FUNCTION public.work_log_activity(p_card_id uuid, p_action text, p_details jsonb, p_mergeable boolean DEFAULT false) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if p_mergeable then
    update public.work_card_activity
    set details = p_details, updated_at = now()
    where card_id = p_card_id
      and action = p_action
      and updated_at > now() - interval '10 minutes';
    if found then
      return;
    end if;
  end if;
  insert into public.work_card_activity (card_id, action, details)
  values (p_card_id, p_action, p_details);
end;
$$;

CREATE FUNCTION public.work_log_card_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_old text;
  v_new text;
begin
  if tg_op = 'INSERT' then
    perform public.work_log_activity(new.id, 'created', '{}'::jsonb);
    return new;
  end if;

  if new.title is distinct from old.title then
    perform public.work_log_activity(new.id, 'renamed', jsonb_build_object('title', new.title), true);
  end if;
  if new.notes is distinct from old.notes then
    perform public.work_log_activity(new.id, 'notes_edited', '{}'::jsonb, true);
  end if;
  if new.status is distinct from old.status then
    perform public.work_log_activity(
      new.id, 'status_changed', jsonb_build_object('from', old.status, 'to', new.status)
    );
  end if;
  if new.due_date is distinct from old.due_date then
    perform public.work_log_activity(
      new.id, 'due_date_changed', jsonb_build_object('to', new.due_date), true
    );
  end if;
  if new.priority is distinct from old.priority then
    perform public.work_log_activity(
      new.id, 'priority_changed', jsonb_build_object('from', old.priority, 'to', new.priority)
    );
  end if;
  if new.area_id is distinct from old.area_id then
    select name into v_old from public.work_areas where id = old.area_id;
    select name into v_new from public.work_areas where id = new.area_id;
    perform public.work_log_activity(
      new.id, 'area_changed', jsonb_build_object('from', v_old, 'to', v_new)
    );
  end if;
  if new.owner_id is distinct from old.owner_id then
    select name into v_new from public.work_people where id = new.owner_id;
    perform public.work_log_activity(new.id, 'owner_changed', jsonb_build_object('to', v_new));
  end if;
  if new.archived_at is distinct from old.archived_at then
    perform public.work_log_activity(
      new.id, case when new.archived_at is null then 'restored' else 'archived' end, '{}'::jsonb
    );
  end if;
  return new;
end;
$$;

CREATE FUNCTION public.work_log_checklist_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if tg_op = 'DELETE' then
    if old.parent_id is null and exists (select 1 from public.work_cards where id = old.card_id) then
      perform public.work_log_activity(
        old.card_id, 'step_deleted', jsonb_build_object('title', old.title)
      );
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.parent_id is null then
      perform public.work_log_activity(
        new.card_id, 'step_added', jsonb_build_object('title', new.title)
      );
    end if;
    return new;
  end if;

  if new.parent_id is null then
    if new.done is distinct from old.done then
      perform public.work_log_activity(
        new.card_id,
        case when new.done then 'step_checked' else 'step_unchecked' end,
        jsonb_build_object('title', new.title)
      );
    end if;
    if new.title is distinct from old.title then
      perform public.work_log_activity(
        new.card_id, 'step_renamed',
        jsonb_build_object('from', old.title, 'to', new.title), true
      );
    end if;
  end if;
  return new;
end;
$$;

CREATE FUNCTION public.work_log_link_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.work_cards where id = old.card_id) then
      perform public.work_log_activity(old.card_id, 'link_removed', jsonb_build_object('name', old.name));
    end if;
    return old;
  end if;
  perform public.work_log_activity(new.card_id, 'link_added', jsonb_build_object('name', new.name));
  return new;
end;
$$;

CREATE FUNCTION public.work_set_card_timestamps() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at = now();
  if new.status = 'done' then
    if tg_op = 'INSERT' or old.status <> 'done' then
      new.completed_at = now();
    elsif old.archived_at is not null and new.archived_at is null then
      -- Restoring a Done card restarts its auto-archive clock.
      new.completed_at = now();
    end if;
  else
    new.completed_at = null;
  end if;
  return new;
end;
$$;

CREATE TABLE private.ai_keys (
    user_id uuid NOT NULL,
    provider text NOT NULL,
    key text NOT NULL,
    saved_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_keys_provider_check CHECK ((provider = ANY (ARRAY['gemini'::text, 'claude'::text, 'openai'::text])))
);

CREATE TABLE private.capture_tokens (
    user_id uuid NOT NULL,
    token text DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text) NOT NULL
);

CREATE TABLE private.finance_pins (
    user_id uuid NOT NULL,
    pin_hash text NOT NULL,
    failed smallint DEFAULT 0 NOT NULL,
    locked_until timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE private.finance_sync (
    id smallint DEFAULT 1 NOT NULL,
    token text DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT finance_sync_id_check CHECK ((id = 1))
);

CREATE TABLE private.settings (
    key text NOT NULL,
    value text NOT NULL
);

CREATE TABLE public.ai_chats (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid DEFAULT auth.uid() NOT NULL,
    title text DEFAULT 'New chat'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.ai_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    chat_id uuid NOT NULL,
    role text NOT NULL,
    content text DEFAULT ''::text NOT NULL,
    actions jsonb,
    status text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_messages_role_check CHECK ((role = ANY (ARRAY['user'::text, 'assistant'::text]))),
    CONSTRAINT ai_messages_status_check CHECK ((status = ANY (ARRAY['proposed'::text, 'done'::text, 'cancelled'::text])))
);

CREATE TABLE public.ai_settings (
    user_id uuid DEFAULT auth.uid() NOT NULL,
    provider text DEFAULT 'gemini'::text NOT NULL,
    model text DEFAULT ''::text NOT NULL,
    ollama_url text DEFAULT ''::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_settings_provider_check CHECK ((provider = ANY (ARRAY['gemini'::text, 'ollama'::text, 'claude'::text, 'openai'::text])))
);

CREATE TABLE public.app_settings (
    id boolean DEFAULT true NOT NULL,
    auto_archive_days integer DEFAULT 7 NOT NULL,
    show_calendar boolean DEFAULT false NOT NULL,
    CONSTRAINT app_settings_auto_archive_days_check CHECK (((auto_archive_days >= 1) AND (auto_archive_days <= 3650))),
    CONSTRAINT app_settings_id_check CHECK (id)
);

CREATE TABLE public.attachments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    card_id uuid,
    item_id uuid,
    path text NOT NULL,
    name text NOT NULL,
    size bigint NOT NULL,
    mime text DEFAULT ''::text NOT NULL,
    added_by uuid DEFAULT auth.uid(),
    added_by_person public.person GENERATED ALWAYS AS (
CASE added_by
    WHEN public.person_one_id() THEN 'one'::public.person
    WHEN public.person_two_id() THEN 'two'::public.person
    ELSE NULL::public.person
END) STORED,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    todo_id uuid,
    CONSTRAINT attachments_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 255))),
    CONSTRAINT attachments_one_owner CHECK ((num_nonnulls(card_id, item_id, todo_id) = 1)),
    CONSTRAINT attachments_size_check CHECK (((size >= 0) AND (size <= 26214400)))
);

CREATE TABLE public.board_cards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    board_id uuid NOT NULL,
    title text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'backlog'::text NOT NULL,
    due_date date,
    priority public.card_priority DEFAULT 'medium'::public.card_priority,
    "position" double precision DEFAULT 0 NOT NULL,
    completed_at timestamp with time zone,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT board_cards_status_check CHECK ((status = ANY (ARRAY['backlog'::text, 'todo'::text, 'doing'::text, 'waiting'::text, 'done'::text]))),
    CONSTRAINT board_cards_title_check CHECK ((length(TRIM(BOTH FROM title)) > 0))
);

CREATE TABLE public.board_checklist_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    board_id uuid NOT NULL,
    card_id uuid NOT NULL,
    parent_id uuid,
    title text NOT NULL,
    done boolean DEFAULT false NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT board_checklist_items_title_check CHECK ((length(TRIM(BOTH FROM title)) > 0))
);

CREATE TABLE public.board_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    board_id uuid NOT NULL,
    card_id uuid NOT NULL,
    name text NOT NULL,
    url text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT board_links_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0)),
    CONSTRAINT board_links_url_check CHECK ((url ~* '^https://[^[:space:]]+$'::text))
);

CREATE TABLE public.boards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    color text DEFAULT 'blue'::text NOT NULL,
    owner_id uuid DEFAULT auth.uid() NOT NULL,
    shared boolean DEFAULT false NOT NULL,
    mode text DEFAULT 'personal'::text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT boards_color_check CHECK ((color ~ '^[a-z]+$'::text)),
    CONSTRAINT boards_mode_check CHECK ((mode = ANY (ARRAY['personal'::text, 'work'::text]))),
    CONSTRAINT boards_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0))
);

CREATE TABLE public.card_activity (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    card_id uuid NOT NULL,
    actor uuid,
    actor_person public.person GENERATED ALWAYS AS (
CASE actor
    WHEN public.person_one_id() THEN 'one'::public.person
    WHEN public.person_two_id() THEN 'two'::public.person
    ELSE NULL::public.person
END) STORED,
    action text NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.card_categories (
    card_id uuid NOT NULL,
    category_id uuid NOT NULL
);

CREATE TABLE public.card_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    card_id uuid NOT NULL,
    author uuid DEFAULT auth.uid() NOT NULL,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    edited_at timestamp with time zone,
    CONSTRAINT card_comments_body_check CHECK (((length(btrim(body)) >= 1) AND (length(btrim(body)) <= 5000)))
);

CREATE TABLE public.card_home_info (
    card_id uuid NOT NULL,
    home_info_id uuid NOT NULL
);

CREATE TABLE public.card_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    from_card uuid NOT NULL,
    to_card uuid NOT NULL,
    reason text DEFAULT 'related'::text NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT card_links_check CHECK ((from_card <> to_card)),
    CONSTRAINT card_links_reason_check CHECK ((reason = ANY (ARRAY['paid_for_by'::text, 'comes_after'::text, 'blocked_by'::text, 'related'::text])))
);

CREATE TABLE public.cards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    status public.card_status DEFAULT 'todo'::public.card_status NOT NULL,
    due_date date,
    assignee public.assignee,
    folder_id uuid,
    "position" double precision DEFAULT 0 NOT NULL,
    completed_at timestamp with time zone,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    priority public.card_priority DEFAULT 'medium'::public.card_priority,
    obsidian_url text,
    drive_url text,
    budget numeric(10,2),
    repeat_count integer,
    repeat_unit text,
    when_on date,
    when_evening boolean DEFAULT false NOT NULL,
    remind_at timestamp with time zone,
    reminded_at timestamp with time zone,
    home_after uuid,
    private_to uuid,
    due_time time without time zone,
    start_date date,
    start_time time without time zone,
    remind_constant boolean DEFAULT false NOT NULL,
    repeat_weekdays boolean DEFAULT false NOT NULL,
    CONSTRAINT cards_budget_check CHECK (((budget IS NULL) OR (budget >= (0)::numeric))),
    CONSTRAINT cards_drive_url_check CHECK (((drive_url IS NULL) OR (drive_url ~ '^https://(drive|docs)\.google\.com/'::text))),
    CONSTRAINT cards_obsidian_url_check CHECK (((obsidian_url IS NULL) OR (obsidian_url ~~ 'obsidian://%'::text))),
    CONSTRAINT cards_repeat_count_check CHECK (((repeat_count IS NULL) OR ((repeat_count >= 1) AND (repeat_count <= 999)))),
    CONSTRAINT cards_repeat_unit_check CHECK (((repeat_unit IS NULL) OR (repeat_unit = ANY (ARRAY['days'::text, 'weeks'::text, 'months'::text, 'years'::text]))))
);

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT categories_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 40)))
);

CREATE TABLE public.checklist_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    card_id uuid NOT NULL,
    parent_id uuid,
    title text NOT NULL,
    details text DEFAULT ''::text NOT NULL,
    done boolean DEFAULT false NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_heading boolean DEFAULT false NOT NULL,
    when_on date,
    remind_at timestamp with time zone,
    reminded_at timestamp with time zone,
    obsidian_url text,
    drive_url text,
    CONSTRAINT checklist_items_drive_url_check CHECK (((drive_url IS NULL) OR (drive_url ~ '^https://(drive|docs)\.google\.com/'::text))),
    CONSTRAINT checklist_items_obsidian_url_check CHECK (((obsidian_url IS NULL) OR (obsidian_url ~* '^obsidian://'::text)))
);

CREATE TABLE public.chore_checks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    chore_id uuid NOT NULL,
    done_on date NOT NULL,
    done_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.chores (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    assignee text DEFAULT 'both'::text NOT NULL,
    weekdays smallint[] DEFAULT '{0,1,2,3,4,5,6}'::smallint[] NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chores_assignee_check CHECK ((assignee = ANY (ARRAY['one'::text, 'two'::text, 'both'::text]))),
    CONSTRAINT chores_title_check CHECK ((length(TRIM(BOTH FROM title)) > 0)),
    CONSTRAINT chores_weekdays_check CHECK ((weekdays <@ ARRAY[(0)::smallint, (1)::smallint, (2)::smallint, (3)::smallint, (4)::smallint, (5)::smallint, (6)::smallint]))
);

CREATE TABLE public.countdowns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner uuid DEFAULT auth.uid() NOT NULL,
    name text NOT NULL,
    emoji text DEFAULT '📅'::text NOT NULL,
    on_date date NOT NULL,
    repeat_yearly boolean DEFAULT false NOT NULL,
    shared boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT countdowns_emoji_check CHECK ((length(emoji) <= 16)),
    CONSTRAINT countdowns_name_check CHECK (((length(name) >= 1) AND (length(name) <= 200)))
);

CREATE TABLE public.expenses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    card_id uuid,
    store text DEFAULT ''::text NOT NULL,
    amount numeric(10,2) NOT NULL,
    spent_on date DEFAULT CURRENT_DATE NOT NULL,
    category text DEFAULT 'Materials'::text NOT NULL,
    paid_by text,
    note text DEFAULT ''::text NOT NULL,
    receipt_path text,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    budget_category text,
    server_path text,
    server_copied_at timestamp with time zone,
    receipt_removed_at timestamp with time zone,
    business boolean DEFAULT false NOT NULL,
    business_name text,
    todo_id uuid,
    CONSTRAINT expenses_amount_check CHECK ((amount >= (0)::numeric)),
    CONSTRAINT expenses_budget_category_check CHECK (((budget_category IS NULL) OR ((length(budget_category) >= 1) AND (length(budget_category) <= 60)))),
    CONSTRAINT expenses_business_name_check CHECK (((business_name IS NULL) OR (length(business_name) <= 120))),
    CONSTRAINT expenses_paid_by_check CHECK (((paid_by IS NULL) OR (paid_by = ANY (ARRAY['one'::text, 'two'::text]))))
);

CREATE TABLE public.fin_balance_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    savings_id uuid,
    account text DEFAULT 'savings'::text NOT NULL,
    balance numeric(12,2) NOT NULL,
    noted_by text,
    noted_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fin_balance_log_account_check CHECK ((account = ANY (ARRAY['savings'::text, 'bills'::text]))),
    CONSTRAINT fin_balance_log_noted_by_check CHECK ((noted_by = ANY (ARRAY['one'::text, 'two'::text])))
);

CREATE TABLE public.fin_bill_payments (
    bill_id uuid NOT NULL,
    due_on date NOT NULL,
    paid_on date DEFAULT CURRENT_DATE NOT NULL,
    paid_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fin_bill_payments_paid_by_check CHECK (((paid_by IS NULL) OR (paid_by = ANY (ARRAY['one'::text, 'two'::text]))))
);

CREATE TABLE public.fin_bills (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    who text DEFAULT 'both'::text NOT NULL,
    category text DEFAULT 'Other'::text NOT NULL,
    amount numeric(12,2) NOT NULL,
    per_year numeric(6,2) DEFAULT 12 NOT NULL,
    due_day smallint,
    next_due date,
    account text DEFAULT 'bills'::text NOT NULL,
    autopay boolean DEFAULT true NOT NULL,
    auto_delivery boolean DEFAULT false NOT NULL,
    link text,
    active boolean DEFAULT true NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    updated_by uuid,
    CONSTRAINT fin_bills_account_check CHECK ((account = ANY (ARRAY['bills'::text, 'spending'::text]))),
    CONSTRAINT fin_bills_amount_check CHECK ((amount >= (0)::numeric)),
    CONSTRAINT fin_bills_category_check CHECK (((length(category) >= 1) AND (length(category) <= 60))),
    CONSTRAINT fin_bills_due_day_check CHECK (((due_day >= 1) AND (due_day <= 31))),
    CONSTRAINT fin_bills_link_check CHECK (((link IS NULL) OR (link ~ '^https://'::text))),
    CONSTRAINT fin_bills_name_check CHECK (((length(name) >= 1) AND (length(name) <= 200))),
    CONSTRAINT fin_bills_notes_check CHECK ((length(notes) <= 2000)),
    CONSTRAINT fin_bills_per_year_check CHECK (((per_year > (0)::numeric) AND (per_year <= (365)::numeric))),
    CONSTRAINT fin_bills_who_check CHECK ((who = ANY (ARRAY['one'::text, 'two'::text, 'both'::text])))
);

CREATE TABLE public.fin_debts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    kind text DEFAULT 'card'::text NOT NULL,
    who text DEFAULT 'both'::text NOT NULL,
    balance numeric(12,2),
    apr numeric(6,3),
    promo_until date,
    apr_after numeric(6,3),
    minimum numeric(10,2),
    planned numeric(10,2),
    due_day smallint,
    paid_in_full boolean DEFAULT false NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    updated_by uuid,
    bill_id uuid,
    CONSTRAINT fin_debts_due_day_check CHECK (((due_day >= 1) AND (due_day <= 31))),
    CONSTRAINT fin_debts_kind_check CHECK ((kind = ANY (ARRAY['card'::text, 'loan'::text]))),
    CONSTRAINT fin_debts_name_check CHECK (((length(name) >= 1) AND (length(name) <= 200))),
    CONSTRAINT fin_debts_notes_check CHECK ((length(notes) <= 2000)),
    CONSTRAINT fin_debts_who_check CHECK ((who = ANY (ARRAY['one'::text, 'two'::text, 'both'::text])))
);

CREATE TABLE public.fin_paystubs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    person text NOT NULL,
    paid_on date NOT NULL,
    gross numeric(10,2),
    take_home numeric(10,2) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fin_paystubs_person_check CHECK ((person = ANY (ARRAY['one'::text, 'two'::text]))),
    CONSTRAINT fin_paystubs_take_home_check CHECK ((take_home >= (0)::numeric))
);

CREATE TABLE public.fin_people (
    person text NOT NULL,
    pay_type text NOT NULL,
    annual_salary numeric(12,2),
    hourly_rate numeric(8,2),
    hours_per_check numeric(6,2),
    frequency text NOT NULL,
    first_payday date NOT NULL,
    take_home numeric(10,2),
    est_pct numeric(6,4),
    take_home_is_estimate boolean DEFAULT true NOT NULL,
    send_bills numeric(10,2),
    send_savings numeric(10,2),
    bills_bank text,
    spending_bank text,
    savings_bank text,
    sends jsonb,
    CONSTRAINT fin_people_bills_bank_check CHECK (((bills_bank IS NULL) OR (length(bills_bank) <= 40))),
    CONSTRAINT fin_people_frequency_check CHECK ((frequency = ANY (ARRAY['weekly'::text, 'biweekly'::text]))),
    CONSTRAINT fin_people_pay_type_check CHECK ((pay_type = ANY (ARRAY['salary'::text, 'hourly'::text]))),
    CONSTRAINT fin_people_person_check CHECK ((person = ANY (ARRAY['one'::text, 'two'::text]))),
    CONSTRAINT fin_people_savings_bank_check CHECK (((savings_bank IS NULL) OR (length(savings_bank) <= 40))),
    CONSTRAINT fin_people_send_bills_check CHECK (((send_bills IS NULL) OR (send_bills >= (0)::numeric))),
    CONSTRAINT fin_people_send_savings_check CHECK (((send_savings IS NULL) OR (send_savings >= (0)::numeric))),
    CONSTRAINT fin_people_spending_bank_check CHECK (((spending_bank IS NULL) OR (length(spending_bank) <= 40)))
);

CREATE TABLE public.fin_plan (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    category text NOT NULL,
    monthly numeric(12,2) DEFAULT 0 NOT NULL,
    color text DEFAULT '#8E8E96'::text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    CONSTRAINT fin_plan_category_check CHECK (((length(category) >= 1) AND (length(category) <= 60))),
    CONSTRAINT fin_plan_monthly_check CHECK ((monthly >= (0)::numeric))
);

CREATE TABLE public.fin_savings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    kind text DEFAULT 'goal'::text NOT NULL,
    balance numeric(12,2) DEFAULT 0 NOT NULL,
    target numeric(12,2),
    "position" double precision DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    contrib_one numeric(12,2),
    contrib_two numeric(12,2),
    contrib_every text DEFAULT 'month'::text NOT NULL,
    CONSTRAINT fin_savings_contrib_every_check CHECK ((contrib_every = ANY (ARRAY['week'::text, '2weeks'::text, 'month'::text]))),
    CONSTRAINT fin_savings_contrib_two_check CHECK (((contrib_two IS NULL) OR (contrib_two >= (0)::numeric))),
    CONSTRAINT fin_savings_contrib_one_check CHECK (((contrib_one IS NULL) OR (contrib_one >= (0)::numeric))),
    CONSTRAINT fin_savings_kind_check CHECK ((kind = ANY (ARRAY['emergency'::text, 'yearly'::text, 'goal'::text]))),
    CONSTRAINT fin_savings_name_check CHECK (((length(name) >= 1) AND (length(name) <= 200)))
);

CREATE TABLE public.fin_settings (
    id smallint DEFAULT 1 NOT NULL,
    split_mode text DEFAULT 'pay'::text NOT NULL,
    split_one smallint DEFAULT 60 NOT NULL,
    emergency_months smallint DEFAULT 3 NOT NULL,
    keep_months smallint DEFAULT 12 NOT NULL,
    server_base_url text,
    bills_balance numeric(12,2),
    bills_balance_at timestamp with time zone,
    bills_balance_by text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    spending_balance numeric(12,2),
    spending_balance_at timestamp with time zone,
    spending_balance_by text,
    CONSTRAINT fin_settings_bills_balance_by_check CHECK ((bills_balance_by = ANY (ARRAY['one'::text, 'two'::text]))),
    CONSTRAINT fin_settings_emergency_months_check CHECK (((emergency_months >= 1) AND (emergency_months <= 12))),
    CONSTRAINT fin_settings_id_check CHECK ((id = 1)),
    CONSTRAINT fin_settings_keep_months_check CHECK (((keep_months >= 1) AND (keep_months <= 120))),
    CONSTRAINT fin_settings_server_base_url_check CHECK (((server_base_url IS NULL) OR (server_base_url ~ '^https://'::text))),
    CONSTRAINT fin_settings_spending_balance_by_check CHECK (((spending_balance_by IS NULL) OR (spending_balance_by = ANY (ARRAY['one'::text, 'two'::text])))),
    CONSTRAINT fin_settings_split_mode_check CHECK ((split_mode = ANY (ARRAY['pay'::text, 'percent'::text]))),
    CONSTRAINT fin_settings_split_one_check CHECK (((split_one >= 0) AND (split_one <= 100)))
);

CREATE TABLE public.focus_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner uuid DEFAULT auth.uid() NOT NULL,
    kind text DEFAULT 'pomo'::text NOT NULL,
    started_at timestamp with time zone NOT NULL,
    ended_at timestamp with time zone NOT NULL,
    pomos smallint DEFAULT 1 NOT NULL,
    card_id uuid,
    item_id uuid,
    todo_id uuid,
    habit_id uuid,
    task_title text DEFAULT ''::text NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT focus_records_check CHECK ((ended_at >= started_at)),
    CONSTRAINT focus_records_kind_check CHECK ((kind = ANY (ARRAY['pomo'::text, 'stopwatch'::text]))),
    CONSTRAINT focus_records_note_check CHECK ((length(note) <= 2000)),
    CONSTRAINT focus_records_pomos_check CHECK (((pomos >= 0) AND (pomos <= 50))),
    CONSTRAINT focus_records_task_title_check CHECK ((length(task_title) <= 300))
);

CREATE TABLE public.folders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    emoji text,
    category_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT folders_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0))
);

CREATE TABLE public.food_storage (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    category text DEFAULT 'Other'::text NOT NULL,
    have numeric(10,2) DEFAULT 0 NOT NULL,
    want numeric(10,2),
    unit text DEFAULT ''::text NOT NULL,
    best_by date,
    place text DEFAULT ''::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT food_storage_category_check CHECK (((length(category) >= 1) AND (length(category) <= 60))),
    CONSTRAINT food_storage_have_check CHECK ((have >= (0)::numeric)),
    CONSTRAINT food_storage_name_check CHECK (((length(name) >= 1) AND (length(name) <= 200))),
    CONSTRAINT food_storage_place_check CHECK ((length(place) <= 100)),
    CONSTRAINT food_storage_unit_check CHECK ((length(unit) <= 30)),
    CONSTRAINT food_storage_want_check CHECK (((want IS NULL) OR (want >= (0)::numeric)))
);

CREATE TABLE public.freezer_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    recipe_id uuid,
    prep_id uuid,
    portions integer DEFAULT 1 NOT NULL,
    portions_left integer DEFAULT 1 NOT NULL,
    frozen_on date DEFAULT CURRENT_DATE NOT NULL,
    use_by date,
    notes text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT freezer_items_name_check CHECK (((length(name) >= 1) AND (length(name) <= 200))),
    CONSTRAINT freezer_items_portions_check CHECK (((portions >= 0) AND (portions <= 999))),
    CONSTRAINT freezer_items_portions_left_check CHECK (((portions_left >= 0) AND (portions_left <= 999)))
);

CREATE TABLE public.google_accounts (
    owner public.person NOT NULL,
    email text NOT NULL,
    refresh_token text NOT NULL,
    access_token text,
    access_expires_at timestamp with time zone,
    connected_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.grocery_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    aisle text DEFAULT 'Other'::text NOT NULL,
    checked boolean DEFAULT false NOT NULL,
    recipe_id uuid,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT grocery_items_aisle_check CHECK (((length(aisle) >= 1) AND (length(aisle) <= 60))),
    CONSTRAINT grocery_items_name_check CHECK (((length(name) >= 1) AND (length(name) <= 300)))
);

CREATE TABLE public.grocery_stores (
    item text NOT NULL,
    store text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT grocery_stores_item_check CHECK (((length(item) >= 1) AND (length(item) <= 200))),
    CONSTRAINT grocery_stores_store_check CHECK ((store = ANY (ARRAY['walmart'::text, 'costco'::text, 'amazon'::text, 'other'::text])))
);

CREATE TABLE public.habit_checks (
    habit_id uuid NOT NULL,
    day date NOT NULL,
    amount numeric DEFAULT 0 NOT NULL,
    done boolean DEFAULT false NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    by_user uuid DEFAULT auth.uid(),
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT habit_checks_amount_check CHECK (((amount >= (0)::numeric) AND (amount <= (1000000)::numeric))),
    CONSTRAINT habit_checks_note_check CHECK ((length(note) <= 500))
);

CREATE TABLE public.habits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner uuid DEFAULT auth.uid() NOT NULL,
    name text NOT NULL,
    icon text DEFAULT '😊'::text NOT NULL,
    icon_path text,
    frequency text DEFAULT 'daily'::text NOT NULL,
    days smallint[] DEFAULT '{0,1,2,3,4,5,6}'::smallint[] NOT NULL,
    per_week smallint DEFAULT 3 NOT NULL,
    every_days smallint DEFAULT 2 NOT NULL,
    goal_kind text DEFAULT 'all'::text NOT NULL,
    goal_amount numeric DEFAULT 1 NOT NULL,
    goal_unit text DEFAULT ''::text NOT NULL,
    check_mode text DEFAULT 'auto'::text NOT NULL,
    record_step numeric DEFAULT 1 NOT NULL,
    start_date date DEFAULT CURRENT_DATE NOT NULL,
    goal_days smallint,
    section text DEFAULT 'Others'::text NOT NULL,
    reminders text[] DEFAULT '{}'::text[] NOT NULL,
    constant_reminder boolean DEFAULT false NOT NULL,
    reminded_key text,
    last_reminded_at timestamp with time zone,
    checkin_style text DEFAULT 'icon'::text NOT NULL,
    shared boolean DEFAULT false NOT NULL,
    archived_at timestamp with time zone,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT habits_check_mode_check CHECK ((check_mode = ANY (ARRAY['auto'::text, 'manual'::text, 'all'::text]))),
    CONSTRAINT habits_checkin_style_check CHECK ((checkin_style = ANY (ARRAY['check'::text, 'icon'::text]))),
    CONSTRAINT habits_every_days_check CHECK (((every_days >= 1) AND (every_days <= 365))),
    CONSTRAINT habits_frequency_check CHECK ((frequency = ANY (ARRAY['daily'::text, 'weekly'::text, 'interval'::text]))),
    CONSTRAINT habits_goal_amount_check CHECK (((goal_amount > (0)::numeric) AND (goal_amount <= (1000000)::numeric))),
    CONSTRAINT habits_goal_days_check CHECK (((goal_days IS NULL) OR ((goal_days >= 1) AND (goal_days <= 3650)))),
    CONSTRAINT habits_goal_kind_check CHECK ((goal_kind = ANY (ARRAY['all'::text, 'amount'::text]))),
    CONSTRAINT habits_goal_unit_check CHECK ((length(goal_unit) <= 30)),
    CONSTRAINT habits_icon_check CHECK ((length(icon) <= 16)),
    CONSTRAINT habits_icon_path_check CHECK (((icon_path IS NULL) OR (length(icon_path) <= 300))),
    CONSTRAINT habits_name_check CHECK (((length(name) >= 1) AND (length(name) <= 200))),
    CONSTRAINT habits_per_week_check CHECK (((per_week >= 1) AND (per_week <= 7))),
    CONSTRAINT habits_record_step_check CHECK (((record_step > (0)::numeric) AND (record_step <= (1000000)::numeric))),
    CONSTRAINT habits_reminders_check CHECK ((cardinality(reminders) <= 10)),
    CONSTRAINT habits_section_check CHECK (((length(section) >= 1) AND (length(section) <= 40)))
);

CREATE TABLE public.home_info (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    category text DEFAULT 'house'::text NOT NULL,
    fields jsonb DEFAULT '[]'::jsonb NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    photo_path text,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT home_info_category_check CHECK ((category = ANY (ARRAY['house'::text, 'vehicle'::text, 'pet'::text, 'other'::text]))),
    CONSTRAINT home_info_fields_check CHECK ((jsonb_typeof(fields) = 'array'::text)),
    CONSTRAINT home_info_name_check CHECK (((length(name) >= 1) AND (length(name) <= 200))),
    CONSTRAINT home_info_notes_check CHECK ((length(notes) <= 10000))
);

CREATE TABLE public.inbox_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    url text,
    source text DEFAULT 'app'::text NOT NULL,
    sent_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inbox_items_note_check CHECK ((length(note) <= 5000)),
    CONSTRAINT inbox_items_source_check CHECK ((source = ANY (ARRAY['app'::text, 'iphone'::text, 'brave'::text, 'email'::text, 'receipt'::text, 'drift'::text, 'updraft'::text, 'ai'::text, 'voice'::text]))),
    CONSTRAINT inbox_items_title_check CHECK (((length(title) >= 1) AND (length(title) <= 500))),
    CONSTRAINT inbox_items_url_check CHECK (((url IS NULL) OR ((url ~* '^https?://'::text) AND (length(url) <= 2000))))
);

CREATE TABLE public.linked_calendars (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    owner public.person NOT NULL,
    url text,
    enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    color text DEFAULT 'blue'::text NOT NULL,
    google_calendar_id text,
    google_can_edit boolean DEFAULT false NOT NULL,
    CONSTRAINT linked_calendars_color_check CHECK ((color = ANY (ARRAY['blue'::text, 'pink'::text, 'purple'::text, 'teal'::text, 'green'::text, 'orange'::text, 'brown'::text, 'gray'::text]))),
    CONSTRAINT linked_calendars_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0)),
    CONSTRAINT linked_calendars_url_check CHECK ((url ~* '^https://'::text)),
    CONSTRAINT linked_calendars_url_or_google CHECK (((url IS NOT NULL) OR (google_calendar_id IS NOT NULL)))
);

CREATE TABLE public.maintenance_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    category public.maintenance_category DEFAULT 'house'::public.maintenance_category NOT NULL,
    interval_count integer DEFAULT 1 NOT NULL,
    interval_unit public.interval_unit DEFAULT 'months'::public.interval_unit NOT NULL,
    last_done date,
    next_due date NOT NULL,
    parts public.parts_kind DEFAULT 'none'::public.parts_kind NOT NULL,
    link text DEFAULT ''::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    pet_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    vehicle_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    last_done_by uuid,
    home_info_id uuid,
    CONSTRAINT maintenance_items_interval_count_check CHECK (((interval_count >= 1) AND (interval_count <= 999))),
    CONSTRAINT maintenance_items_title_check CHECK ((length(TRIM(BOTH FROM title)) > 0))
);

CREATE TABLE public.matrix_views (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner uuid DEFAULT auth.uid() NOT NULL,
    name text NOT NULL,
    quads jsonb NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    mode text DEFAULT 'personal'::text NOT NULL,
    CONSTRAINT matrix_views_mode_check CHECK ((mode = ANY (ARRAY['personal'::text, 'work'::text]))),
    CONSTRAINT matrix_views_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 60))),
    CONSTRAINT matrix_views_quads_check CHECK (((jsonb_typeof(quads) = 'array'::text) AND (jsonb_array_length(quads) = 4)))
);

CREATE TABLE public.meal_plan (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    day date NOT NULL,
    meal text DEFAULT 'dinner'::text NOT NULL,
    recipe_id uuid,
    note text DEFAULT ''::text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    prep_recipe_id uuid,
    CONSTRAINT meal_plan_check CHECK (((recipe_id IS NOT NULL) OR (length(note) > 0))),
    CONSTRAINT meal_plan_meal_check CHECK ((meal = ANY (ARRAY['breakfast'::text, 'lunch'::text, 'dinner'::text, 'snack'::text]))),
    CONSTRAINT meal_plan_note_check CHECK ((length(note) <= 300))
);

CREATE TABLE public.meal_prep_recipes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    prep_id uuid NOT NULL,
    recipe_id uuid NOT NULL,
    portions smallint DEFAULT 4 NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT meal_prep_recipes_portions_check CHECK (((portions >= 1) AND (portions <= 200)))
);

CREATE TABLE public.meal_prep_tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    prep_id uuid NOT NULL,
    title text NOT NULL,
    done boolean DEFAULT false NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT meal_prep_tasks_title_check CHECK (((length(title) >= 1) AND (length(title) <= 300)))
);

CREATE TABLE public.meal_preps (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    prep_on date NOT NULL,
    title text DEFAULT ''::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    kind text DEFAULT 'weekly'::text NOT NULL,
    CONSTRAINT meal_preps_kind_check CHECK ((kind = ANY (ARRAY['weekly'::text, 'freezer'::text]))),
    CONSTRAINT meal_preps_notes_check CHECK ((length(notes) <= 5000)),
    CONSTRAINT meal_preps_title_check CHECK ((length(title) <= 200))
);

CREATE TABLE public.pantry_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    aisle text DEFAULT 'Other'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pantry_items_aisle_check CHECK (((length(aisle) >= 1) AND (length(aisle) <= 60))),
    CONSTRAINT pantry_items_name_check CHECK (((length(name) >= 1) AND (length(name) <= 200)))
);

CREATE TABLE public.pets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT pets_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0))
);

CREATE TABLE public.photos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    item_id uuid,
    path text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    card_id uuid,
    todo_id uuid,
    CONSTRAINT photos_one_owner CHECK ((num_nonnulls(card_id, item_id, todo_id) = 1))
);

CREATE TABLE public.project_templates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner uuid DEFAULT auth.uid() NOT NULL,
    shared boolean DEFAULT true NOT NULL,
    name text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    steps jsonb DEFAULT '[]'::jsonb NOT NULL,
    priority text,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT project_templates_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 200))),
    CONSTRAINT project_templates_priority_check CHECK ((priority = ANY (ARRAY['high'::text, 'medium'::text, 'low'::text]))),
    CONSTRAINT project_templates_steps_check CHECK ((jsonb_typeof(steps) = 'array'::text))
);

CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid DEFAULT auth.uid() NOT NULL,
    endpoint text NOT NULL,
    p256dh text NOT NULL,
    auth text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT push_subscriptions_endpoint_check CHECK (((endpoint ~ '^https://'::text) AND (length(endpoint) <= 2000)))
);

CREATE TABLE public.recipes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    ingredients text DEFAULT ''::text NOT NULL,
    directions text DEFAULT ''::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    nutrition text DEFAULT ''::text NOT NULL,
    servings text DEFAULT ''::text NOT NULL,
    prep_time text DEFAULT ''::text NOT NULL,
    cook_time text DEFAULT ''::text NOT NULL,
    total_time text DEFAULT ''::text NOT NULL,
    source text DEFAULT ''::text NOT NULL,
    source_url text,
    photo_path text,
    rating smallint DEFAULT 0 NOT NULL,
    favorite boolean DEFAULT false NOT NULL,
    categories text[] DEFAULT '{}'::text[] NOT NULL,
    paprika_uid text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT recipes_cook_time_check CHECK ((length(cook_time) <= 100)),
    CONSTRAINT recipes_description_check CHECK ((length(description) <= 5000)),
    CONSTRAINT recipes_directions_check CHECK ((length(directions) <= 50000)),
    CONSTRAINT recipes_ingredients_check CHECK ((length(ingredients) <= 20000)),
    CONSTRAINT recipes_notes_check CHECK ((length(notes) <= 20000)),
    CONSTRAINT recipes_nutrition_check CHECK ((length(nutrition) <= 5000)),
    CONSTRAINT recipes_prep_time_check CHECK ((length(prep_time) <= 100)),
    CONSTRAINT recipes_rating_check CHECK (((rating >= 0) AND (rating <= 5))),
    CONSTRAINT recipes_servings_check CHECK ((length(servings) <= 100)),
    CONSTRAINT recipes_source_check CHECK ((length(source) <= 300)),
    CONSTRAINT recipes_source_url_check CHECK (((source_url IS NULL) OR (source_url ~ '^https?://'::text))),
    CONSTRAINT recipes_title_check CHECK (((length(title) >= 1) AND (length(title) <= 300))),
    CONSTRAINT recipes_total_time_check CHECK ((length(total_time) <= 100))
);

CREATE TABLE public.saved_filters (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner uuid DEFAULT auth.uid() NOT NULL,
    name text NOT NULL,
    emoji text,
    rules jsonb DEFAULT '{}'::jsonb NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT saved_filters_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 80))),
    CONSTRAINT saved_filters_rules_check CHECK ((jsonb_typeof(rules) = 'object'::text))
);

CREATE TABLE public.shopping_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    card_id uuid NOT NULL,
    title text NOT NULL,
    link text,
    price numeric(10,2),
    bought boolean DEFAULT false NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    item_id uuid,
    CONSTRAINT shopping_items_link_check CHECK (((link IS NULL) OR (link ~* '^https://'::text))),
    CONSTRAINT shopping_items_price_check CHECK (((price IS NULL) OR (price >= (0)::numeric)))
);

CREATE TABLE public.todo_buys (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    todo_id uuid NOT NULL,
    title text NOT NULL,
    price numeric(10,2),
    link text,
    bought boolean DEFAULT false NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT todo_buys_link_check CHECK (((link IS NULL) OR (link ~* '^https://'::text))),
    CONSTRAINT todo_buys_price_check CHECK (((price IS NULL) OR (price >= (0)::numeric))),
    CONSTRAINT todo_buys_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 300)))
);

CREATE TABLE public.todo_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    todo_id uuid NOT NULL,
    title text NOT NULL,
    done boolean DEFAULT false NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT todo_items_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 300)))
);

CREATE TABLE public.todos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    folder_id uuid NOT NULL,
    title text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    done boolean DEFAULT false NOT NULL,
    completed_at timestamp with time zone,
    when_on date,
    "position" double precision DEFAULT 0 NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    remind_at timestamp with time zone,
    reminded_at timestamp with time zone,
    when_evening boolean DEFAULT false NOT NULL,
    someday boolean DEFAULT false NOT NULL,
    repeat_count integer,
    repeat_unit text,
    CONSTRAINT todos_repeat_count_check CHECK (((repeat_count IS NULL) OR ((repeat_count >= 1) AND (repeat_count <= 999)))),
    CONSTRAINT todos_repeat_unit_check CHECK (((repeat_unit IS NULL) OR (repeat_unit = ANY (ARRAY['days'::text, 'weeks'::text, 'months'::text, 'years'::text])))),
    CONSTRAINT todos_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 300)))
);

CREATE TABLE public.user_settings (
    user_id uuid DEFAULT auth.uid() NOT NULL,
    accent text DEFAULT 'green'::text NOT NULL,
    projects_background text,
    maintenance_background text,
    calendar_background text,
    work_background text,
    glow text DEFAULT 'normal'::text NOT NULL,
    look_theme text,
    photo_blur boolean DEFAULT false NOT NULL,
    menu_layout jsonb,
    notify_enabled boolean DEFAULT false NOT NULL,
    notify_hour smallint DEFAULT 7 NOT NULL,
    CONSTRAINT user_settings_accent_check CHECK (((accent = ANY (ARRAY['green'::text, 'pink'::text, 'blue'::text, 'orange'::text, 'purple'::text, 'pastel'::text, 'darkgreen'::text])) OR (accent ~ '^#[0-9a-f]{6}$'::text))),
    CONSTRAINT user_settings_calendar_background_check CHECK ((calendar_background ~ '^((color|gradient):[a-z]+|photo:backgrounds/[0-9a-f-]+\.jpg)$'::text)),
    CONSTRAINT user_settings_glow_check CHECK ((glow = ANY (ARRAY['off'::text, 'low'::text, 'normal'::text]))),
    CONSTRAINT user_settings_look_theme_check CHECK (((look_theme IS NULL) OR (look_theme ~ '^[a-z]+$'::text))),
    CONSTRAINT user_settings_maintenance_background_check CHECK ((maintenance_background ~ '^((color|gradient):[a-z]+|photo:backgrounds/[0-9a-f-]+\.jpg)$'::text)),
    CONSTRAINT user_settings_notify_hour_check CHECK (((notify_hour >= 0) AND (notify_hour <= 23))),
    CONSTRAINT user_settings_projects_background_check CHECK ((projects_background ~ '^((color|gradient):[a-z]+|photo:backgrounds/[0-9a-f-]+\.jpg)$'::text)),
    CONSTRAINT user_settings_work_background_check CHECK ((work_background ~ '^((color|gradient):[a-z]+|photo:backgrounds/[0-9a-f-]+\.jpg)$'::text))
);

CREATE TABLE public.vehicles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vehicles_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0))
);

CREATE TABLE public.work_areas (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    color text DEFAULT 'blue'::text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    emoji text,
    CONSTRAINT work_areas_color_check CHECK ((color ~ '^[a-z]+$'::text)),
    CONSTRAINT work_areas_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0))
);

CREATE TABLE public.work_card_activity (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    card_id uuid NOT NULL,
    action text NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.work_cards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    status text DEFAULT 'backlog'::text NOT NULL,
    due_date date,
    priority public.card_priority DEFAULT 'medium'::public.card_priority,
    area_id uuid,
    owner_id uuid,
    "position" double precision DEFAULT 0 NOT NULL,
    completed_at timestamp with time zone,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    home_after uuid,
    when_on date,
    remind_at timestamp with time zone,
    reminded_at timestamp with time zone,
    due_time time without time zone,
    start_date date,
    start_time time without time zone,
    remind_constant boolean DEFAULT false NOT NULL,
    repeat_count integer,
    repeat_unit text,
    repeat_weekdays boolean DEFAULT false NOT NULL,
    CONSTRAINT work_cards_repeat_count_check CHECK (((repeat_count IS NULL) OR ((repeat_count >= 1) AND (repeat_count <= 999)))),
    CONSTRAINT work_cards_repeat_unit_check CHECK (((repeat_unit IS NULL) OR (repeat_unit = ANY (ARRAY['days'::text, 'weeks'::text, 'months'::text, 'years'::text])))),
    CONSTRAINT work_cards_status_check CHECK ((status = ANY (ARRAY['backlog'::text, 'todo'::text, 'doing'::text, 'waiting'::text, 'done'::text]))),
    CONSTRAINT work_cards_title_check CHECK ((length(TRIM(BOTH FROM title)) > 0))
);

CREATE TABLE public.work_checklist_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    card_id uuid NOT NULL,
    parent_id uuid,
    title text NOT NULL,
    done boolean DEFAULT false NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT work_checklist_items_title_check CHECK ((length(TRIM(BOTH FROM title)) > 0))
);

CREATE TABLE public.work_inbox (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    link text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT work_inbox_link_check CHECK (((link IS NULL) OR (link ~* '^https://'::text))),
    CONSTRAINT work_inbox_title_check CHECK ((length(TRIM(BOTH FROM title)) > 0))
);

CREATE TABLE public.work_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    card_id uuid NOT NULL,
    name text NOT NULL,
    url text NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT work_links_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0)),
    CONSTRAINT work_links_url_check CHECK ((url ~* '^https://[^[:space:]]+$'::text))
);

CREATE TABLE public.work_people (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    initials text DEFAULT ''::text NOT NULL,
    color text DEFAULT 'blue'::text NOT NULL,
    is_lead boolean DEFAULT false NOT NULL,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT work_people_color_check CHECK ((color ~ '^[a-z]+$'::text)),
    CONSTRAINT work_people_initials_check CHECK ((length(initials) <= 3)),
    CONSTRAINT work_people_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0))
);

CREATE TABLE public.work_todos (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    area_id uuid NOT NULL,
    title text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    done boolean DEFAULT false NOT NULL,
    completed_at timestamp with time zone,
    when_on date,
    "position" double precision DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    remind_at timestamp with time zone,
    reminded_at timestamp with time zone,
    CONSTRAINT work_todos_title_check CHECK ((length(TRIM(BOTH FROM title)) > 0))
);

ALTER TABLE ONLY private.ai_keys
    ADD CONSTRAINT ai_keys_pkey PRIMARY KEY (user_id, provider);

ALTER TABLE ONLY private.capture_tokens
    ADD CONSTRAINT capture_tokens_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY private.capture_tokens
    ADD CONSTRAINT capture_tokens_token_key UNIQUE (token);

ALTER TABLE ONLY private.finance_pins
    ADD CONSTRAINT finance_pins_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY private.finance_sync
    ADD CONSTRAINT finance_sync_pkey PRIMARY KEY (id);

ALTER TABLE ONLY private.settings
    ADD CONSTRAINT settings_pkey PRIMARY KEY (key);

ALTER TABLE ONLY public.ai_chats
    ADD CONSTRAINT ai_chats_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ai_messages
    ADD CONSTRAINT ai_messages_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ai_settings
    ADD CONSTRAINT ai_settings_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_path_key UNIQUE (path);

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.board_cards
    ADD CONSTRAINT board_cards_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.board_checklist_items
    ADD CONSTRAINT board_checklist_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.board_links
    ADD CONSTRAINT board_links_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.boards
    ADD CONSTRAINT boards_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.card_activity
    ADD CONSTRAINT card_activity_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.card_categories
    ADD CONSTRAINT card_categories_pkey PRIMARY KEY (card_id, category_id);

ALTER TABLE ONLY public.card_comments
    ADD CONSTRAINT card_comments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.card_home_info
    ADD CONSTRAINT card_home_info_pkey PRIMARY KEY (card_id, home_info_id);

ALTER TABLE ONLY public.card_links
    ADD CONSTRAINT card_links_from_card_to_card_key UNIQUE (from_card, to_card);

ALTER TABLE ONLY public.card_links
    ADD CONSTRAINT card_links_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cards
    ADD CONSTRAINT cards_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.checklist_items
    ADD CONSTRAINT checklist_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.chore_checks
    ADD CONSTRAINT chore_checks_chore_id_done_on_key UNIQUE (chore_id, done_on);

ALTER TABLE ONLY public.chore_checks
    ADD CONSTRAINT chore_checks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.chores
    ADD CONSTRAINT chores_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.countdowns
    ADD CONSTRAINT countdowns_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fin_balance_log
    ADD CONSTRAINT fin_balance_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fin_bill_payments
    ADD CONSTRAINT fin_bill_payments_pkey PRIMARY KEY (bill_id, due_on);

ALTER TABLE ONLY public.fin_bills
    ADD CONSTRAINT fin_bills_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fin_debts
    ADD CONSTRAINT fin_debts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fin_paystubs
    ADD CONSTRAINT fin_paystubs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fin_people
    ADD CONSTRAINT fin_people_pkey PRIMARY KEY (person);

ALTER TABLE ONLY public.fin_plan
    ADD CONSTRAINT fin_plan_category_key UNIQUE (category);

ALTER TABLE ONLY public.fin_plan
    ADD CONSTRAINT fin_plan_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fin_savings
    ADD CONSTRAINT fin_savings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.fin_settings
    ADD CONSTRAINT fin_settings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.focus_records
    ADD CONSTRAINT focus_records_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.folders
    ADD CONSTRAINT folders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.food_storage
    ADD CONSTRAINT food_storage_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.freezer_items
    ADD CONSTRAINT freezer_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.google_accounts
    ADD CONSTRAINT google_accounts_pkey PRIMARY KEY (owner);

ALTER TABLE ONLY public.grocery_items
    ADD CONSTRAINT grocery_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.grocery_stores
    ADD CONSTRAINT grocery_stores_pkey PRIMARY KEY (item);

ALTER TABLE ONLY public.habit_checks
    ADD CONSTRAINT habit_checks_pkey PRIMARY KEY (habit_id, day);

ALTER TABLE ONLY public.habits
    ADD CONSTRAINT habits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.home_info
    ADD CONSTRAINT home_info_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.inbox_items
    ADD CONSTRAINT inbox_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.linked_calendars
    ADD CONSTRAINT linked_calendars_google_unique UNIQUE (owner, google_calendar_id);

ALTER TABLE ONLY public.linked_calendars
    ADD CONSTRAINT linked_calendars_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.maintenance_items
    ADD CONSTRAINT maintenance_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.matrix_views
    ADD CONSTRAINT matrix_views_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.meal_plan
    ADD CONSTRAINT meal_plan_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.meal_prep_recipes
    ADD CONSTRAINT meal_prep_recipes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.meal_prep_tasks
    ADD CONSTRAINT meal_prep_tasks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.meal_preps
    ADD CONSTRAINT meal_preps_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pantry_items
    ADD CONSTRAINT pantry_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.pets
    ADD CONSTRAINT pets_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_path_key UNIQUE (path);

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.project_templates
    ADD CONSTRAINT project_templates_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_endpoint_key UNIQUE (endpoint);

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.recipes
    ADD CONSTRAINT recipes_paprika_uid_key UNIQUE (paprika_uid);

ALTER TABLE ONLY public.recipes
    ADD CONSTRAINT recipes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.saved_filters
    ADD CONSTRAINT saved_filters_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shopping_items
    ADD CONSTRAINT shopping_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.todo_buys
    ADD CONSTRAINT todo_buys_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.todo_items
    ADD CONSTRAINT todo_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.todos
    ADD CONSTRAINT todos_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_settings
    ADD CONSTRAINT user_settings_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.vehicles
    ADD CONSTRAINT vehicles_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_areas
    ADD CONSTRAINT work_areas_name_key UNIQUE (name);

ALTER TABLE ONLY public.work_areas
    ADD CONSTRAINT work_areas_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_card_activity
    ADD CONSTRAINT work_card_activity_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_cards
    ADD CONSTRAINT work_cards_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_checklist_items
    ADD CONSTRAINT work_checklist_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_inbox
    ADD CONSTRAINT work_inbox_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_links
    ADD CONSTRAINT work_links_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_people
    ADD CONSTRAINT work_people_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_todos
    ADD CONSTRAINT work_todos_pkey PRIMARY KEY (id);

CREATE INDEX ai_messages_chat ON public.ai_messages USING btree (chat_id, created_at);

CREATE INDEX attachments_card_id_idx ON public.attachments USING btree (card_id);

CREATE INDEX attachments_item_id_idx ON public.attachments USING btree (item_id);

CREATE INDEX attachments_todo_idx ON public.attachments USING btree (todo_id);

CREATE INDEX board_cards_board_id_idx ON public.board_cards USING btree (board_id);

CREATE INDEX board_checklist_items_board_id_idx ON public.board_checklist_items USING btree (board_id);

CREATE INDEX board_checklist_items_card_id_idx ON public.board_checklist_items USING btree (card_id);

CREATE INDEX board_links_board_id_idx ON public.board_links USING btree (board_id);

CREATE INDEX board_links_card_id_idx ON public.board_links USING btree (card_id);

CREATE INDEX boards_owner_id_idx ON public.boards USING btree (owner_id);

CREATE INDEX card_activity_card_id_updated_at_idx ON public.card_activity USING btree (card_id, updated_at DESC);

CREATE INDEX card_categories_category_idx ON public.card_categories USING btree (category_id);

CREATE INDEX card_comments_card ON public.card_comments USING btree (card_id, created_at);

CREATE INDEX card_home_info_info_idx ON public.card_home_info USING btree (home_info_id);

CREATE INDEX card_links_from_card_idx ON public.card_links USING btree (from_card);

CREATE INDEX card_links_to_card_idx ON public.card_links USING btree (to_card);

CREATE INDEX cards_folder_id_idx ON public.cards USING btree (folder_id);

CREATE INDEX checklist_items_card_id_idx ON public.checklist_items USING btree (card_id);

CREATE INDEX checklist_items_parent_id_idx ON public.checklist_items USING btree (parent_id);

CREATE INDEX chore_checks_done_on_idx ON public.chore_checks USING btree (done_on);

CREATE INDEX countdowns_owner_idx ON public.countdowns USING btree (owner);

CREATE INDEX expenses_card_id_idx ON public.expenses USING btree (card_id);

CREATE INDEX expenses_spent_on_idx ON public.expenses USING btree (spent_on);

CREATE INDEX fin_balance_log_idx ON public.fin_balance_log USING btree (savings_id, noted_at DESC);

CREATE INDEX fin_paystubs_person_idx ON public.fin_paystubs USING btree (person, paid_on DESC);

CREATE INDEX focus_records_owner_started_idx ON public.focus_records USING btree (owner, started_at DESC);

CREATE INDEX habits_owner_idx ON public.habits USING btree (owner);

CREATE INDEX inbox_items_created_at_idx ON public.inbox_items USING btree (created_at DESC);

CREATE INDEX maintenance_items_next_due_idx ON public.maintenance_items USING btree (next_due);

CREATE INDEX meal_plan_day_idx ON public.meal_plan USING btree (day);

CREATE INDEX meal_plan_prep_recipe_idx ON public.meal_plan USING btree (prep_recipe_id);

CREATE INDEX meal_prep_recipes_prep_idx ON public.meal_prep_recipes USING btree (prep_id);

CREATE INDEX meal_prep_tasks_prep_idx ON public.meal_prep_tasks USING btree (prep_id);

CREATE INDEX meal_preps_prep_on_idx ON public.meal_preps USING btree (prep_on);

CREATE INDEX photos_card_id_idx ON public.photos USING btree (card_id);

CREATE INDEX photos_item_id_idx ON public.photos USING btree (item_id);

CREATE INDEX photos_todo_idx ON public.photos USING btree (todo_id);

CREATE INDEX push_subscriptions_user_idx ON public.push_subscriptions USING btree (user_id);

CREATE INDEX recipes_title_idx ON public.recipes USING btree (lower(title));

CREATE INDEX shopping_items_card_id_idx ON public.shopping_items USING btree (card_id);

CREATE INDEX shopping_items_item_id_idx ON public.shopping_items USING btree (item_id);

CREATE INDEX todo_buys_todo_idx ON public.todo_buys USING btree (todo_id);

CREATE INDEX todo_items_todo_idx ON public.todo_items USING btree (todo_id);

CREATE INDEX todos_folder_idx ON public.todos USING btree (folder_id);

CREATE INDEX work_card_activity_card_id_updated_at_idx ON public.work_card_activity USING btree (card_id, updated_at DESC);

CREATE INDEX work_cards_area_id_idx ON public.work_cards USING btree (area_id);

CREATE INDEX work_cards_owner_id_idx ON public.work_cards USING btree (owner_id);

CREATE INDEX work_checklist_items_card_id_idx ON public.work_checklist_items USING btree (card_id);

CREATE INDEX work_checklist_items_parent_id_idx ON public.work_checklist_items USING btree (parent_id);

CREATE INDEX work_links_card_id_idx ON public.work_links USING btree (card_id);

CREATE INDEX work_todos_area_idx ON public.work_todos USING btree (area_id);

CREATE TRIGGER app_settings_auto_archive AFTER UPDATE OF auto_archive_days ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.auto_archive_after_setting_change();

CREATE TRIGGER attachments_log_activity AFTER INSERT OR DELETE ON public.attachments FOR EACH ROW EXECUTE FUNCTION public.log_attachment_change();

CREATE TRIGGER card_area_categories AFTER INSERT OR UPDATE OF folder_id ON public.cards FOR EACH ROW EXECUTE FUNCTION public.card_area_categories();

CREATE TRIGGER cards_log_activity AFTER INSERT OR UPDATE ON public.cards FOR EACH ROW EXECUTE FUNCTION public.log_card_change();

CREATE TRIGGER cards_set_timestamps BEFORE INSERT OR UPDATE ON public.cards FOR EACH ROW EXECUTE FUNCTION public.set_card_timestamps();

CREATE TRIGGER checklist_items_log_activity AFTER INSERT OR DELETE OR UPDATE ON public.checklist_items FOR EACH ROW EXECUTE FUNCTION public.log_checklist_change();

CREATE TRIGGER fin_bills_touch BEFORE INSERT OR UPDATE ON public.fin_bills FOR EACH ROW EXECUTE FUNCTION public.fin_touch();

CREATE TRIGGER fin_debts_touch BEFORE INSERT OR UPDATE ON public.fin_debts FOR EACH ROW EXECUTE FUNCTION public.fin_touch();

CREATE TRIGGER maintenance_items_set_updated_at BEFORE UPDATE ON public.maintenance_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER photos_log_activity AFTER INSERT OR DELETE ON public.photos FOR EACH ROW EXECUTE FUNCTION public.log_photo_change();

CREATE TRIGGER shopping_items_log_activity AFTER INSERT OR DELETE OR UPDATE ON public.shopping_items FOR EACH ROW EXECUTE FUNCTION public.log_shopping_change();

CREATE TRIGGER unlink_deleted_pet AFTER DELETE ON public.pets FOR EACH ROW EXECUTE FUNCTION public.unlink_deleted_pet();

CREATE TRIGGER unlink_deleted_vehicle AFTER DELETE ON public.vehicles FOR EACH ROW EXECUTE FUNCTION public.unlink_deleted_vehicle();

CREATE TRIGGER work_cards_log_activity AFTER INSERT OR UPDATE ON public.work_cards FOR EACH ROW EXECUTE FUNCTION public.work_log_card_change();

CREATE TRIGGER work_cards_set_timestamps BEFORE INSERT OR UPDATE ON public.work_cards FOR EACH ROW EXECUTE FUNCTION public.work_set_card_timestamps();

CREATE TRIGGER work_checklist_log_activity AFTER INSERT OR DELETE OR UPDATE ON public.work_checklist_items FOR EACH ROW EXECUTE FUNCTION public.work_log_checklist_change();

CREATE TRIGGER work_links_log_activity AFTER INSERT OR DELETE ON public.work_links FOR EACH ROW EXECUTE FUNCTION public.work_log_link_change();

ALTER TABLE ONLY private.ai_keys
    ADD CONSTRAINT ai_keys_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY private.capture_tokens
    ADD CONSTRAINT capture_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ai_chats
    ADD CONSTRAINT ai_chats_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ai_messages
    ADD CONSTRAINT ai_messages_chat_id_fkey FOREIGN KEY (chat_id) REFERENCES public.ai_chats(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ai_settings
    ADD CONSTRAINT ai_settings_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.checklist_items(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_todo_id_fkey FOREIGN KEY (todo_id) REFERENCES public.todos(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.board_cards
    ADD CONSTRAINT board_cards_board_id_fkey FOREIGN KEY (board_id) REFERENCES public.boards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.board_checklist_items
    ADD CONSTRAINT board_checklist_items_board_id_fkey FOREIGN KEY (board_id) REFERENCES public.boards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.board_checklist_items
    ADD CONSTRAINT board_checklist_items_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.board_cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.board_checklist_items
    ADD CONSTRAINT board_checklist_items_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.board_checklist_items(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.board_links
    ADD CONSTRAINT board_links_board_id_fkey FOREIGN KEY (board_id) REFERENCES public.boards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.board_links
    ADD CONSTRAINT board_links_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.board_cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.boards
    ADD CONSTRAINT boards_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.card_activity
    ADD CONSTRAINT card_activity_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.card_categories
    ADD CONSTRAINT card_categories_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.card_categories
    ADD CONSTRAINT card_categories_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.card_comments
    ADD CONSTRAINT card_comments_author_fkey FOREIGN KEY (author) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.card_comments
    ADD CONSTRAINT card_comments_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.card_home_info
    ADD CONSTRAINT card_home_info_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.card_home_info
    ADD CONSTRAINT card_home_info_home_info_id_fkey FOREIGN KEY (home_info_id) REFERENCES public.home_info(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.card_links
    ADD CONSTRAINT card_links_from_card_fkey FOREIGN KEY (from_card) REFERENCES public.cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.card_links
    ADD CONSTRAINT card_links_to_card_fkey FOREIGN KEY (to_card) REFERENCES public.cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.cards
    ADD CONSTRAINT cards_folder_id_fkey FOREIGN KEY (folder_id) REFERENCES public.folders(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.cards
    ADD CONSTRAINT cards_home_after_fkey FOREIGN KEY (home_after) REFERENCES public.folders(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.cards
    ADD CONSTRAINT cards_private_to_fkey FOREIGN KEY (private_to) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.checklist_items
    ADD CONSTRAINT checklist_items_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.checklist_items
    ADD CONSTRAINT checklist_items_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.checklist_items(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.chore_checks
    ADD CONSTRAINT chore_checks_chore_id_fkey FOREIGN KEY (chore_id) REFERENCES public.chores(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.chore_checks
    ADD CONSTRAINT chore_checks_done_by_fkey FOREIGN KEY (done_by) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.countdowns
    ADD CONSTRAINT countdowns_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.cards(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.expenses
    ADD CONSTRAINT expenses_todo_id_fkey FOREIGN KEY (todo_id) REFERENCES public.todos(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.fin_balance_log
    ADD CONSTRAINT fin_balance_log_savings_id_fkey FOREIGN KEY (savings_id) REFERENCES public.fin_savings(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fin_bill_payments
    ADD CONSTRAINT fin_bill_payments_bill_id_fkey FOREIGN KEY (bill_id) REFERENCES public.fin_bills(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fin_debts
    ADD CONSTRAINT fin_debts_bill_id_fkey FOREIGN KEY (bill_id) REFERENCES public.fin_bills(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.focus_records
    ADD CONSTRAINT focus_records_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.cards(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.focus_records
    ADD CONSTRAINT focus_records_habit_fk FOREIGN KEY (habit_id) REFERENCES public.habits(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.focus_records
    ADD CONSTRAINT focus_records_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.checklist_items(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.focus_records
    ADD CONSTRAINT focus_records_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.focus_records
    ADD CONSTRAINT focus_records_todo_id_fkey FOREIGN KEY (todo_id) REFERENCES public.todos(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.freezer_items
    ADD CONSTRAINT freezer_items_prep_id_fkey FOREIGN KEY (prep_id) REFERENCES public.meal_preps(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.freezer_items
    ADD CONSTRAINT freezer_items_recipe_id_fkey FOREIGN KEY (recipe_id) REFERENCES public.recipes(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.grocery_items
    ADD CONSTRAINT grocery_items_recipe_id_fkey FOREIGN KEY (recipe_id) REFERENCES public.recipes(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.habit_checks
    ADD CONSTRAINT habit_checks_by_user_fkey FOREIGN KEY (by_user) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.habit_checks
    ADD CONSTRAINT habit_checks_habit_id_fkey FOREIGN KEY (habit_id) REFERENCES public.habits(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.habits
    ADD CONSTRAINT habits_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.maintenance_items
    ADD CONSTRAINT maintenance_items_home_info_id_fkey FOREIGN KEY (home_info_id) REFERENCES public.home_info(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.matrix_views
    ADD CONSTRAINT matrix_views_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.meal_plan
    ADD CONSTRAINT meal_plan_prep_recipe_id_fkey FOREIGN KEY (prep_recipe_id) REFERENCES public.meal_prep_recipes(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.meal_plan
    ADD CONSTRAINT meal_plan_recipe_id_fkey FOREIGN KEY (recipe_id) REFERENCES public.recipes(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.meal_prep_recipes
    ADD CONSTRAINT meal_prep_recipes_prep_id_fkey FOREIGN KEY (prep_id) REFERENCES public.meal_preps(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.meal_prep_recipes
    ADD CONSTRAINT meal_prep_recipes_recipe_id_fkey FOREIGN KEY (recipe_id) REFERENCES public.recipes(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.meal_prep_tasks
    ADD CONSTRAINT meal_prep_tasks_prep_id_fkey FOREIGN KEY (prep_id) REFERENCES public.meal_preps(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.checklist_items(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.photos
    ADD CONSTRAINT photos_todo_id_fkey FOREIGN KEY (todo_id) REFERENCES public.todos(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.project_templates
    ADD CONSTRAINT project_templates_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.saved_filters
    ADD CONSTRAINT saved_filters_owner_fkey FOREIGN KEY (owner) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.shopping_items
    ADD CONSTRAINT shopping_items_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.shopping_items
    ADD CONSTRAINT shopping_items_item_id_fkey FOREIGN KEY (item_id) REFERENCES public.checklist_items(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.todo_buys
    ADD CONSTRAINT todo_buys_todo_id_fkey FOREIGN KEY (todo_id) REFERENCES public.todos(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.todo_items
    ADD CONSTRAINT todo_items_todo_id_fkey FOREIGN KEY (todo_id) REFERENCES public.todos(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.todos
    ADD CONSTRAINT todos_folder_id_fkey FOREIGN KEY (folder_id) REFERENCES public.folders(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_settings
    ADD CONSTRAINT user_settings_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.work_card_activity
    ADD CONSTRAINT work_card_activity_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.work_cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.work_cards
    ADD CONSTRAINT work_cards_area_id_fkey FOREIGN KEY (area_id) REFERENCES public.work_areas(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.work_cards
    ADD CONSTRAINT work_cards_home_after_fkey FOREIGN KEY (home_after) REFERENCES public.work_areas(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.work_cards
    ADD CONSTRAINT work_cards_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.work_people(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.work_checklist_items
    ADD CONSTRAINT work_checklist_items_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.work_cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.work_checklist_items
    ADD CONSTRAINT work_checklist_items_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.work_checklist_items(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.work_links
    ADD CONSTRAINT work_links_card_id_fkey FOREIGN KEY (card_id) REFERENCES public.work_cards(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.work_todos
    ADD CONSTRAINT work_todos_area_id_fkey FOREIGN KEY (area_id) REFERENCES public.work_areas(id) ON DELETE CASCADE;

CREATE POLICY "Add own countdowns" ON public.countdowns FOR INSERT TO authenticated WITH CHECK ((owner = auth.uid()));

CREATE POLICY "Add own habits" ON public.habits FOR INSERT TO authenticated WITH CHECK ((owner = auth.uid()));

CREATE POLICY "Cards of boards you can use" ON public.board_cards TO authenticated USING (( SELECT public.can_use_board(board_cards.board_id) AS can_use_board)) WITH CHECK (( SELECT public.can_use_board(board_cards.board_id) AS can_use_board));

CREATE POLICY "Change own countdowns" ON public.countdowns FOR UPDATE TO authenticated USING ((owner = auth.uid())) WITH CHECK ((owner = auth.uid()));

CREATE POLICY "Change own habits" ON public.habits FOR UPDATE TO authenticated USING ((owner = auth.uid())) WITH CHECK ((owner = auth.uid()));

CREATE POLICY "Change your own templates" ON public.project_templates FOR UPDATE TO authenticated USING ((owner = auth.uid())) WITH CHECK ((owner = auth.uid()));

CREATE POLICY "Check in own or shared habits" ON public.habit_checks TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.habits h
  WHERE ((h.id = habit_checks.habit_id) AND ((h.owner = auth.uid()) OR h.shared))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.habits h
  WHERE ((h.id = habit_checks.habit_id) AND ((h.owner = auth.uid()) OR h.shared)))));

CREATE POLICY "Delete own countdowns" ON public.countdowns FOR DELETE TO authenticated USING ((owner = auth.uid()));

CREATE POLICY "Delete own habits" ON public.habits FOR DELETE TO authenticated USING ((owner = auth.uid()));

CREATE POLICY "Delete your own comments" ON public.card_comments FOR DELETE TO authenticated USING ((author = auth.uid()));

CREATE POLICY "Delete your own templates" ON public.project_templates FOR DELETE TO authenticated USING ((owner = auth.uid()));

CREATE POLICY "Each person's own Matrix views" ON public.matrix_views TO authenticated USING ((owner = auth.uid())) WITH CHECK ((owner = auth.uid()));

CREATE POLICY "Each person's own filters" ON public.saved_filters TO authenticated USING ((owner = auth.uid())) WITH CHECK ((owner = auth.uid()));

CREATE POLICY "Edit your own comments" ON public.card_comments FOR UPDATE TO authenticated USING ((author = auth.uid())) WITH CHECK ((author = auth.uid()));

CREATE POLICY "Links of boards you can use" ON public.board_links TO authenticated USING (( SELECT public.can_use_board(board_links.board_id) AS can_use_board)) WITH CHECK (( SELECT public.can_use_board(board_links.board_id) AS can_use_board));

CREATE POLICY "Logged-in users can add files as themselves" ON public.attachments FOR INSERT TO authenticated WITH CHECK (((added_by = ( SELECT auth.uid() AS uid)) AND public.can_see_card(card_id) AND public.can_see_item(item_id)));

CREATE POLICY "Logged-in users can change" ON public.app_settings FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users can read" ON public.app_settings FOR SELECT TO authenticated USING (true);

CREATE POLICY "Logged-in users can read" ON public.user_settings FOR SELECT TO authenticated USING (true);

CREATE POLICY "Logged-in users can read history" ON public.card_activity FOR SELECT TO authenticated USING (public.can_see_card(card_id));

CREATE POLICY "Logged-in users can remove files" ON public.attachments FOR DELETE TO authenticated USING ((public.can_see_card(card_id) AND public.can_see_item(item_id)));

CREATE POLICY "Logged-in users can see files" ON public.attachments FOR SELECT TO authenticated USING ((public.can_see_card(card_id) AND public.can_see_item(item_id)));

CREATE POLICY "Logged-in users have full access" ON public.card_categories TO authenticated USING (public.can_see_card(card_id)) WITH CHECK (public.can_see_card(card_id));

CREATE POLICY "Logged-in users have full access" ON public.card_home_info TO authenticated USING (public.can_see_card(card_id)) WITH CHECK (public.can_see_card(card_id));

CREATE POLICY "Logged-in users have full access" ON public.card_links TO authenticated USING ((public.can_see_card(from_card) AND public.can_see_card(to_card))) WITH CHECK ((public.can_see_card(from_card) AND public.can_see_card(to_card)));

CREATE POLICY "Logged-in users have full access" ON public.cards TO authenticated USING (((private_to IS NULL) OR (private_to = ( SELECT auth.uid() AS uid)))) WITH CHECK (((private_to IS NULL) OR (private_to = ( SELECT auth.uid() AS uid))));

CREATE POLICY "Logged-in users have full access" ON public.categories TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.checklist_items TO authenticated USING (public.can_see_card(card_id)) WITH CHECK (public.can_see_card(card_id));

CREATE POLICY "Logged-in users have full access" ON public.chore_checks TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.chores TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.events TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.expenses TO authenticated USING (public.can_see_card(card_id)) WITH CHECK (public.can_see_card(card_id));

CREATE POLICY "Logged-in users have full access" ON public.folders TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.food_storage TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.freezer_items TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.grocery_items TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.grocery_stores TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.home_info TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.inbox_items TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.linked_calendars TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.maintenance_items TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.meal_plan TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.meal_prep_recipes TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.meal_prep_tasks TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.meal_preps TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.pantry_items TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.pets TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.photos TO authenticated USING ((public.can_see_card(card_id) AND public.can_see_item(item_id))) WITH CHECK ((public.can_see_card(card_id) AND public.can_see_item(item_id)));

CREATE POLICY "Logged-in users have full access" ON public.recipes TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.shopping_items TO authenticated USING (public.can_see_card(card_id)) WITH CHECK (public.can_see_card(card_id));

CREATE POLICY "Logged-in users have full access" ON public.todo_buys TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.todo_items TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.todos TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Logged-in users have full access" ON public.vehicles TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Make your own boards" ON public.boards FOR INSERT TO authenticated WITH CHECK ((owner_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Make your own templates" ON public.project_templates FOR INSERT TO authenticated WITH CHECK ((owner = auth.uid()));

CREATE POLICY "Only person one" ON public.work_areas TO authenticated USING (( SELECT public.is_owner() AS is_owner)) WITH CHECK (( SELECT public.is_owner() AS is_owner));

CREATE POLICY "Only person one" ON public.work_cards TO authenticated USING (( SELECT public.is_owner() AS is_owner)) WITH CHECK (( SELECT public.is_owner() AS is_owner));

CREATE POLICY "Only person one" ON public.work_checklist_items TO authenticated USING (( SELECT public.is_owner() AS is_owner)) WITH CHECK (( SELECT public.is_owner() AS is_owner));

CREATE POLICY "Only person one" ON public.work_inbox TO authenticated USING (( SELECT public.is_owner() AS is_owner)) WITH CHECK (( SELECT public.is_owner() AS is_owner));

CREATE POLICY "Only person one" ON public.work_links TO authenticated USING (( SELECT public.is_owner() AS is_owner)) WITH CHECK (( SELECT public.is_owner() AS is_owner));

CREATE POLICY "Only person one" ON public.work_people TO authenticated USING (( SELECT public.is_owner() AS is_owner)) WITH CHECK (( SELECT public.is_owner() AS is_owner));

CREATE POLICY "Only person one" ON public.work_todos TO authenticated USING (( SELECT public.is_owner() AS is_owner)) WITH CHECK (( SELECT public.is_owner() AS is_owner));

CREATE POLICY "Only person one can read" ON public.work_card_activity FOR SELECT TO authenticated USING (( SELECT public.is_owner() AS is_owner));

CREATE POLICY "Only the owner changes a board" ON public.boards FOR UPDATE TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((owner_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Only the owner deletes a board" ON public.boards FOR DELETE TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Own devices" ON public.push_subscriptions TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Own focus records" ON public.focus_records TO authenticated USING ((owner = auth.uid())) WITH CHECK ((owner = auth.uid()));

CREATE POLICY "Read comments on projects you can see" ON public.card_comments FOR SELECT TO authenticated USING (public.can_see_card(card_id));

CREATE POLICY "See own or shared countdowns" ON public.countdowns FOR SELECT TO authenticated USING (((owner = auth.uid()) OR shared));

CREATE POLICY "See own or shared habits" ON public.habits FOR SELECT TO authenticated USING (((owner = auth.uid()) OR shared));

CREATE POLICY "See your own or shared boards" ON public.boards FOR SELECT TO authenticated USING (((owner_id = ( SELECT auth.uid() AS uid)) OR shared));

CREATE POLICY "See your templates and shared ones" ON public.project_templates FOR SELECT TO authenticated USING (((owner = auth.uid()) OR shared));

CREATE POLICY "Steps of boards you can use" ON public.board_checklist_items TO authenticated USING (( SELECT public.can_use_board(board_checklist_items.board_id) AS can_use_board)) WITH CHECK (( SELECT public.can_use_board(board_checklist_items.board_id) AS can_use_board));

CREATE POLICY "Users can add their own" ON public.user_settings FOR INSERT TO authenticated WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Users can change their own" ON public.user_settings FOR UPDATE TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY "Write your own comments" ON public.card_comments FOR INSERT TO authenticated WITH CHECK (((author = auth.uid()) AND public.can_see_card(card_id)));

CREATE POLICY "The two people only" ON public.fin_balance_log TO authenticated USING (( SELECT public.is_finance_member() AS is_finance_member)) WITH CHECK (( SELECT public.is_finance_member() AS is_finance_member));

CREATE POLICY "The two people only" ON public.fin_bill_payments TO authenticated USING (( SELECT public.is_finance_member() AS is_finance_member)) WITH CHECK (( SELECT public.is_finance_member() AS is_finance_member));

CREATE POLICY "The two people only" ON public.fin_bills TO authenticated USING (( SELECT public.is_finance_member() AS is_finance_member)) WITH CHECK (( SELECT public.is_finance_member() AS is_finance_member));

CREATE POLICY "The two people only" ON public.fin_debts TO authenticated USING (( SELECT public.is_finance_member() AS is_finance_member)) WITH CHECK (( SELECT public.is_finance_member() AS is_finance_member));

CREATE POLICY "The two people only" ON public.fin_paystubs TO authenticated USING (( SELECT public.is_finance_member() AS is_finance_member)) WITH CHECK (( SELECT public.is_finance_member() AS is_finance_member));

CREATE POLICY "The two people only" ON public.fin_people TO authenticated USING (( SELECT public.is_finance_member() AS is_finance_member)) WITH CHECK (( SELECT public.is_finance_member() AS is_finance_member));

CREATE POLICY "The two people only" ON public.fin_plan TO authenticated USING (( SELECT public.is_finance_member() AS is_finance_member)) WITH CHECK (( SELECT public.is_finance_member() AS is_finance_member));

CREATE POLICY "The two people only" ON public.fin_savings TO authenticated USING (( SELECT public.is_finance_member() AS is_finance_member)) WITH CHECK (( SELECT public.is_finance_member() AS is_finance_member));

CREATE POLICY "The two people only" ON public.fin_settings TO authenticated USING (( SELECT public.is_finance_member() AS is_finance_member)) WITH CHECK (( SELECT public.is_finance_member() AS is_finance_member));

ALTER TABLE public.ai_chats ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.board_cards ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.board_checklist_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.board_links ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.boards ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.card_activity ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.card_categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.card_comments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.card_home_info ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.card_links ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cards ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.checklist_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.chore_checks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.chores ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.countdowns ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fin_balance_log ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fin_bill_payments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fin_bills ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fin_debts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fin_paystubs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fin_people ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fin_plan ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fin_savings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fin_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.focus_records ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.food_storage ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.freezer_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.google_accounts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.grocery_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.grocery_stores ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.habit_checks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.habits ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.home_info ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inbox_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.linked_calendars ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.maintenance_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.matrix_views ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.meal_plan ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.meal_prep_recipes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.meal_prep_tasks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.meal_preps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own ai settings" ON public.ai_settings TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "own chat messages" ON public.ai_messages TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.ai_chats c
  WHERE ((c.id = ai_messages.chat_id) AND (c.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.ai_chats c
  WHERE ((c.id = ai_messages.chat_id) AND (c.user_id = auth.uid())))));

CREATE POLICY "own chats" ON public.ai_chats TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));

ALTER TABLE public.pantry_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.pets ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.photos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.project_templates ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.saved_filters ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.shopping_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.todo_buys ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.todo_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_areas ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_card_activity ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_cards ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_checklist_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_inbox ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_links ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_people ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_todos ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Who may use what. Supabase gives every new table and function to everyone by
-- default, so take that back first, then hand out exactly what's needed. (Row
-- level security above decides which rows.)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated, service_role;
revoke all on all sequences in schema public from anon, authenticated, service_role;
revoke all on all functions in schema public from anon, authenticated, service_role;
revoke all on schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;
REVOKE ALL ON FUNCTION public.ai_key_for(p_user uuid, p_provider text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ai_key_for(p_user uuid, p_provider text) TO service_role;
REVOKE ALL ON FUNCTION public.ai_key_save(p_provider text, p_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ai_key_save(p_provider text, p_key text) TO authenticated;
GRANT ALL ON FUNCTION public.ai_key_save(p_provider text, p_key text) TO service_role;
REVOKE ALL ON FUNCTION public.ai_key_saved(p_provider text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ai_key_saved(p_provider text) TO authenticated;
GRANT ALL ON FUNCTION public.ai_key_saved(p_provider text) TO service_role;
GRANT ALL ON FUNCTION public.auto_archive_after_setting_change() TO anon;
GRANT ALL ON FUNCTION public.auto_archive_after_setting_change() TO authenticated;
GRANT ALL ON FUNCTION public.auto_archive_after_setting_change() TO service_role;
REVOKE ALL ON FUNCTION public.auto_archive_cards() FROM PUBLIC;
GRANT ALL ON FUNCTION public.auto_archive_cards() TO authenticated;
GRANT ALL ON FUNCTION public.auto_archive_cards() TO service_role;
REVOKE ALL ON FUNCTION public.calendar_feed_events(feed_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.calendar_feed_events(feed_token text) TO anon;
GRANT ALL ON FUNCTION public.calendar_feed_events(feed_token text) TO authenticated;
GRANT ALL ON FUNCTION public.calendar_feed_events(feed_token text) TO service_role;
GRANT ALL ON TABLE public.events TO anon;
GRANT ALL ON TABLE public.events TO authenticated;
GRANT ALL ON TABLE public.events TO service_role;
REVOKE ALL ON FUNCTION public.calendar_feed_tagged_events(feed_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.calendar_feed_tagged_events(feed_token text) TO anon;
GRANT ALL ON FUNCTION public.calendar_feed_tagged_events(feed_token text) TO authenticated;
GRANT ALL ON FUNCTION public.calendar_feed_tagged_events(feed_token text) TO service_role;
REVOKE ALL ON FUNCTION public.calendar_feed_token() FROM PUBLIC;
GRANT ALL ON FUNCTION public.calendar_feed_token() TO authenticated;
GRANT ALL ON FUNCTION public.calendar_feed_token() TO service_role;
REVOKE ALL ON FUNCTION public.can_see_card(p_card_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_see_card(p_card_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_see_card(p_card_id uuid) TO service_role;
REVOKE ALL ON FUNCTION public.can_see_item(p_item_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.can_see_item(p_item_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_see_item(p_item_id uuid) TO service_role;
GRANT ALL ON FUNCTION public.can_use_board(p_board_id uuid) TO anon;
GRANT ALL ON FUNCTION public.can_use_board(p_board_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.can_use_board(p_board_id uuid) TO service_role;
REVOKE ALL ON FUNCTION public.capture_inbox(capture_key text, p_title text, p_note text, p_url text, p_source text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.capture_inbox(capture_key text, p_title text, p_note text, p_url text, p_source text) TO anon;
GRANT ALL ON FUNCTION public.capture_inbox(capture_key text, p_title text, p_note text, p_url text, p_source text) TO authenticated;
GRANT ALL ON FUNCTION public.capture_inbox(capture_key text, p_title text, p_note text, p_url text, p_source text) TO service_role;
REVOKE ALL ON FUNCTION public.capture_token() FROM PUBLIC;
GRANT ALL ON FUNCTION public.capture_token() TO authenticated;
GRANT ALL ON FUNCTION public.capture_token() TO service_role;
REVOKE ALL ON FUNCTION public.capture_work_inbox(capture_key text, p_title text, p_note text, p_url text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.capture_work_inbox(capture_key text, p_title text, p_note text, p_url text) TO anon;
GRANT ALL ON FUNCTION public.capture_work_inbox(capture_key text, p_title text, p_note text, p_url text) TO authenticated;
GRANT ALL ON FUNCTION public.capture_work_inbox(capture_key text, p_title text, p_note text, p_url text) TO service_role;
GRANT ALL ON FUNCTION public.card_area_categories() TO anon;
GRANT ALL ON FUNCTION public.card_area_categories() TO authenticated;
GRANT ALL ON FUNCTION public.card_area_categories() TO service_role;
REVOKE ALL ON FUNCTION public.fin_savings_add(p_id uuid, p_amount numeric, p_by text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fin_savings_add(p_id uuid, p_amount numeric, p_by text) TO authenticated;
GRANT ALL ON FUNCTION public.fin_savings_add(p_id uuid, p_amount numeric, p_by text) TO service_role;
GRANT ALL ON FUNCTION public.fin_touch() TO anon;
GRANT ALL ON FUNCTION public.fin_touch() TO authenticated;
GRANT ALL ON FUNCTION public.fin_touch() TO service_role;
REVOKE ALL ON FUNCTION public.finance_check_pin(p_pin text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_check_pin(p_pin text) TO authenticated;
GRANT ALL ON FUNCTION public.finance_check_pin(p_pin text) TO service_role;
REVOKE ALL ON FUNCTION public.finance_clear_pin(p_pin text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_clear_pin(p_pin text) TO authenticated;
GRANT ALL ON FUNCTION public.finance_clear_pin(p_pin text) TO service_role;
REVOKE ALL ON FUNCTION public.finance_has_pin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_has_pin() TO authenticated;
GRANT ALL ON FUNCTION public.finance_has_pin() TO service_role;
REVOKE ALL ON FUNCTION public.finance_set_pin(p_pin text, p_old text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_set_pin(p_pin text, p_old text) TO authenticated;
GRANT ALL ON FUNCTION public.finance_set_pin(p_pin text, p_old text) TO service_role;
REVOKE ALL ON FUNCTION public.finance_storage_usage() FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_storage_usage() TO authenticated;
GRANT ALL ON FUNCTION public.finance_storage_usage() TO service_role;
REVOKE ALL ON FUNCTION public.finance_sync_ok(p_token text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_sync_ok(p_token text) TO service_role;
REVOKE ALL ON FUNCTION public.finance_sync_token(p_reset boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.finance_sync_token(p_reset boolean) TO authenticated;
GRANT ALL ON FUNCTION public.finance_sync_token(p_reset boolean) TO service_role;
REVOKE ALL ON FUNCTION public.google_connections() FROM PUBLIC;
GRANT ALL ON FUNCTION public.google_connections() TO authenticated;
GRANT ALL ON FUNCTION public.google_connections() TO service_role;
GRANT ALL ON FUNCTION public.is_finance_member() TO anon;
GRANT ALL ON FUNCTION public.is_finance_member() TO authenticated;
GRANT ALL ON FUNCTION public.is_finance_member() TO service_role;
GRANT ALL ON FUNCTION public.is_owner() TO anon;
GRANT ALL ON FUNCTION public.is_owner() TO authenticated;
GRANT ALL ON FUNCTION public.is_owner() TO service_role;
REVOKE ALL ON FUNCTION public.key_owner(capture_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.key_owner(capture_key text) TO service_role;
REVOKE ALL ON FUNCTION public.log_attachment_change() FROM PUBLIC;
GRANT ALL ON FUNCTION public.log_attachment_change() TO service_role;
REVOKE ALL ON FUNCTION public.log_card_activity(p_card_id uuid, p_actor uuid, p_action text, p_details jsonb, p_mergeable boolean, p_merge_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.log_card_activity(p_card_id uuid, p_actor uuid, p_action text, p_details jsonb, p_mergeable boolean, p_merge_key text) TO service_role;
GRANT ALL ON FUNCTION public.log_card_change() TO anon;
GRANT ALL ON FUNCTION public.log_card_change() TO authenticated;
GRANT ALL ON FUNCTION public.log_card_change() TO service_role;
GRANT ALL ON FUNCTION public.log_checklist_change() TO anon;
GRANT ALL ON FUNCTION public.log_checklist_change() TO authenticated;
GRANT ALL ON FUNCTION public.log_checklist_change() TO service_role;
GRANT ALL ON FUNCTION public.log_photo_change() TO anon;
GRANT ALL ON FUNCTION public.log_photo_change() TO authenticated;
GRANT ALL ON FUNCTION public.log_photo_change() TO service_role;
REVOKE ALL ON FUNCTION public.log_shopping_change() FROM PUBLIC;
GRANT ALL ON FUNCTION public.log_shopping_change() TO service_role;
REVOKE ALL ON FUNCTION public.notify_secret_ok(p_secret text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_secret_ok(p_secret text) TO service_role;
REVOKE ALL ON FUNCTION public.notify_tick() FROM PUBLIC;
GRANT ALL ON FUNCTION public.notify_tick() TO service_role;
REVOKE ALL ON FUNCTION public.private_expense_stubs() FROM PUBLIC;
GRANT ALL ON FUNCTION public.private_expense_stubs() TO authenticated;
GRANT ALL ON FUNCTION public.private_expense_stubs() TO service_role;
REVOKE ALL ON FUNCTION public.push_keys() FROM PUBLIC;
GRANT ALL ON FUNCTION public.push_keys() TO service_role;
REVOKE ALL ON FUNCTION public.push_keys_save(p_public text, p_private text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.push_keys_save(p_public text, p_private text) TO service_role;
REVOKE ALL ON FUNCTION public.reminder_tick() FROM PUBLIC;
GRANT ALL ON FUNCTION public.reminder_tick() TO service_role;
REVOKE ALL ON FUNCTION public.reminders_feed(capture_key text, p_days integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reminders_feed(capture_key text, p_days integer) TO anon;
GRANT ALL ON FUNCTION public.reminders_feed(capture_key text, p_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.reminders_feed(capture_key text, p_days integer) TO service_role;
REVOKE ALL ON FUNCTION public.reset_calendar_feed_token() FROM PUBLIC;
GRANT ALL ON FUNCTION public.reset_calendar_feed_token() TO authenticated;
GRANT ALL ON FUNCTION public.reset_calendar_feed_token() TO service_role;
REVOKE ALL ON FUNCTION public.reset_capture_token() FROM PUBLIC;
GRANT ALL ON FUNCTION public.reset_capture_token() TO authenticated;
GRANT ALL ON FUNCTION public.reset_capture_token() TO service_role;
GRANT ALL ON FUNCTION public.set_card_timestamps() TO anon;
GRANT ALL ON FUNCTION public.set_card_timestamps() TO authenticated;
GRANT ALL ON FUNCTION public.set_card_timestamps() TO service_role;
GRANT ALL ON FUNCTION public.set_updated_at() TO anon;
GRANT ALL ON FUNCTION public.set_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.set_updated_at() TO service_role;
GRANT ALL ON FUNCTION public.unlink_deleted_pet() TO anon;
GRANT ALL ON FUNCTION public.unlink_deleted_pet() TO authenticated;
GRANT ALL ON FUNCTION public.unlink_deleted_pet() TO service_role;
GRANT ALL ON FUNCTION public.unlink_deleted_vehicle() TO anon;
GRANT ALL ON FUNCTION public.unlink_deleted_vehicle() TO authenticated;
GRANT ALL ON FUNCTION public.unlink_deleted_vehicle() TO service_role;
REVOKE ALL ON FUNCTION public.work_auto_archive_cards() FROM PUBLIC;
GRANT ALL ON FUNCTION public.work_auto_archive_cards() TO service_role;
REVOKE ALL ON FUNCTION public.work_log_activity(p_card_id uuid, p_action text, p_details jsonb, p_mergeable boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.work_log_activity(p_card_id uuid, p_action text, p_details jsonb, p_mergeable boolean) TO service_role;
GRANT ALL ON FUNCTION public.work_log_card_change() TO anon;
GRANT ALL ON FUNCTION public.work_log_card_change() TO authenticated;
GRANT ALL ON FUNCTION public.work_log_card_change() TO service_role;
GRANT ALL ON FUNCTION public.work_log_checklist_change() TO anon;
GRANT ALL ON FUNCTION public.work_log_checklist_change() TO authenticated;
GRANT ALL ON FUNCTION public.work_log_checklist_change() TO service_role;
GRANT ALL ON FUNCTION public.work_log_link_change() TO anon;
GRANT ALL ON FUNCTION public.work_log_link_change() TO authenticated;
GRANT ALL ON FUNCTION public.work_log_link_change() TO service_role;
GRANT ALL ON FUNCTION public.work_set_card_timestamps() TO anon;
GRANT ALL ON FUNCTION public.work_set_card_timestamps() TO authenticated;
GRANT ALL ON FUNCTION public.work_set_card_timestamps() TO service_role;
GRANT ALL ON TABLE public.ai_chats TO anon;
GRANT ALL ON TABLE public.ai_chats TO authenticated;
GRANT ALL ON TABLE public.ai_chats TO service_role;
GRANT ALL ON TABLE public.ai_messages TO anon;
GRANT ALL ON TABLE public.ai_messages TO authenticated;
GRANT ALL ON TABLE public.ai_messages TO service_role;
GRANT ALL ON TABLE public.ai_settings TO anon;
GRANT ALL ON TABLE public.ai_settings TO authenticated;
GRANT ALL ON TABLE public.ai_settings TO service_role;
GRANT ALL ON TABLE public.app_settings TO anon;
GRANT ALL ON TABLE public.app_settings TO authenticated;
GRANT ALL ON TABLE public.app_settings TO service_role;
GRANT UPDATE(auto_archive_days) ON TABLE public.app_settings TO authenticated;
GRANT UPDATE(show_calendar) ON TABLE public.app_settings TO authenticated;
GRANT ALL ON TABLE public.attachments TO authenticated;
GRANT ALL ON TABLE public.attachments TO service_role;
GRANT ALL ON TABLE public.board_cards TO anon;
GRANT ALL ON TABLE public.board_cards TO authenticated;
GRANT ALL ON TABLE public.board_cards TO service_role;
GRANT ALL ON TABLE public.board_checklist_items TO anon;
GRANT ALL ON TABLE public.board_checklist_items TO authenticated;
GRANT ALL ON TABLE public.board_checklist_items TO service_role;
GRANT ALL ON TABLE public.board_links TO anon;
GRANT ALL ON TABLE public.board_links TO authenticated;
GRANT ALL ON TABLE public.board_links TO service_role;
GRANT ALL ON TABLE public.boards TO anon;
GRANT ALL ON TABLE public.boards TO authenticated;
GRANT ALL ON TABLE public.boards TO service_role;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE ON TABLE public.card_activity TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE ON TABLE public.card_activity TO authenticated;
GRANT ALL ON TABLE public.card_activity TO service_role;
GRANT ALL ON TABLE public.card_categories TO anon;
GRANT ALL ON TABLE public.card_categories TO authenticated;
GRANT ALL ON TABLE public.card_categories TO service_role;
GRANT ALL ON TABLE public.card_comments TO anon;
GRANT ALL ON TABLE public.card_comments TO authenticated;
GRANT ALL ON TABLE public.card_comments TO service_role;
GRANT ALL ON TABLE public.card_home_info TO anon;
GRANT ALL ON TABLE public.card_home_info TO authenticated;
GRANT ALL ON TABLE public.card_home_info TO service_role;
GRANT ALL ON TABLE public.card_links TO anon;
GRANT ALL ON TABLE public.card_links TO authenticated;
GRANT ALL ON TABLE public.card_links TO service_role;
GRANT ALL ON TABLE public.cards TO anon;
GRANT ALL ON TABLE public.cards TO authenticated;
GRANT ALL ON TABLE public.cards TO service_role;
GRANT ALL ON TABLE public.categories TO anon;
GRANT ALL ON TABLE public.categories TO authenticated;
GRANT ALL ON TABLE public.categories TO service_role;
GRANT ALL ON TABLE public.checklist_items TO anon;
GRANT ALL ON TABLE public.checklist_items TO authenticated;
GRANT ALL ON TABLE public.checklist_items TO service_role;
GRANT ALL ON TABLE public.chore_checks TO anon;
GRANT ALL ON TABLE public.chore_checks TO authenticated;
GRANT ALL ON TABLE public.chore_checks TO service_role;
GRANT ALL ON TABLE public.chores TO anon;
GRANT ALL ON TABLE public.chores TO authenticated;
GRANT ALL ON TABLE public.chores TO service_role;
GRANT ALL ON TABLE public.countdowns TO anon;
GRANT ALL ON TABLE public.countdowns TO authenticated;
GRANT ALL ON TABLE public.countdowns TO service_role;
GRANT ALL ON TABLE public.expenses TO anon;
GRANT ALL ON TABLE public.expenses TO authenticated;
GRANT ALL ON TABLE public.expenses TO service_role;
GRANT ALL ON TABLE public.fin_balance_log TO anon;
GRANT ALL ON TABLE public.fin_balance_log TO authenticated;
GRANT ALL ON TABLE public.fin_balance_log TO service_role;
GRANT ALL ON TABLE public.fin_bill_payments TO anon;
GRANT ALL ON TABLE public.fin_bill_payments TO authenticated;
GRANT ALL ON TABLE public.fin_bill_payments TO service_role;
GRANT ALL ON TABLE public.fin_bills TO anon;
GRANT ALL ON TABLE public.fin_bills TO authenticated;
GRANT ALL ON TABLE public.fin_bills TO service_role;
GRANT ALL ON TABLE public.fin_debts TO anon;
GRANT ALL ON TABLE public.fin_debts TO authenticated;
GRANT ALL ON TABLE public.fin_debts TO service_role;
GRANT ALL ON TABLE public.fin_paystubs TO anon;
GRANT ALL ON TABLE public.fin_paystubs TO authenticated;
GRANT ALL ON TABLE public.fin_paystubs TO service_role;
GRANT ALL ON TABLE public.fin_people TO anon;
GRANT ALL ON TABLE public.fin_people TO authenticated;
GRANT ALL ON TABLE public.fin_people TO service_role;
GRANT ALL ON TABLE public.fin_plan TO anon;
GRANT ALL ON TABLE public.fin_plan TO authenticated;
GRANT ALL ON TABLE public.fin_plan TO service_role;
GRANT ALL ON TABLE public.fin_savings TO anon;
GRANT ALL ON TABLE public.fin_savings TO authenticated;
GRANT ALL ON TABLE public.fin_savings TO service_role;
GRANT ALL ON TABLE public.fin_settings TO anon;
GRANT ALL ON TABLE public.fin_settings TO authenticated;
GRANT ALL ON TABLE public.fin_settings TO service_role;
GRANT ALL ON TABLE public.focus_records TO anon;
GRANT ALL ON TABLE public.focus_records TO authenticated;
GRANT ALL ON TABLE public.focus_records TO service_role;
GRANT ALL ON TABLE public.folders TO anon;
GRANT ALL ON TABLE public.folders TO authenticated;
GRANT ALL ON TABLE public.folders TO service_role;
GRANT ALL ON TABLE public.food_storage TO anon;
GRANT ALL ON TABLE public.food_storage TO authenticated;
GRANT ALL ON TABLE public.food_storage TO service_role;
GRANT ALL ON TABLE public.freezer_items TO anon;
GRANT ALL ON TABLE public.freezer_items TO authenticated;
GRANT ALL ON TABLE public.freezer_items TO service_role;
GRANT ALL ON TABLE public.google_accounts TO service_role;
GRANT ALL ON TABLE public.grocery_items TO anon;
GRANT ALL ON TABLE public.grocery_items TO authenticated;
GRANT ALL ON TABLE public.grocery_items TO service_role;
GRANT ALL ON TABLE public.grocery_stores TO anon;
GRANT ALL ON TABLE public.grocery_stores TO authenticated;
GRANT ALL ON TABLE public.grocery_stores TO service_role;
GRANT ALL ON TABLE public.habit_checks TO anon;
GRANT ALL ON TABLE public.habit_checks TO authenticated;
GRANT ALL ON TABLE public.habit_checks TO service_role;
GRANT ALL ON TABLE public.habits TO anon;
GRANT ALL ON TABLE public.habits TO authenticated;
GRANT ALL ON TABLE public.habits TO service_role;
GRANT ALL ON TABLE public.home_info TO anon;
GRANT ALL ON TABLE public.home_info TO authenticated;
GRANT ALL ON TABLE public.home_info TO service_role;
GRANT ALL ON TABLE public.inbox_items TO anon;
GRANT ALL ON TABLE public.inbox_items TO authenticated;
GRANT ALL ON TABLE public.inbox_items TO service_role;
GRANT ALL ON TABLE public.linked_calendars TO anon;
GRANT ALL ON TABLE public.linked_calendars TO authenticated;
GRANT ALL ON TABLE public.linked_calendars TO service_role;
GRANT ALL ON TABLE public.maintenance_items TO anon;
GRANT ALL ON TABLE public.maintenance_items TO authenticated;
GRANT ALL ON TABLE public.maintenance_items TO service_role;
GRANT ALL ON TABLE public.matrix_views TO anon;
GRANT ALL ON TABLE public.matrix_views TO authenticated;
GRANT ALL ON TABLE public.matrix_views TO service_role;
GRANT ALL ON TABLE public.meal_plan TO anon;
GRANT ALL ON TABLE public.meal_plan TO authenticated;
GRANT ALL ON TABLE public.meal_plan TO service_role;
GRANT ALL ON TABLE public.meal_prep_recipes TO anon;
GRANT ALL ON TABLE public.meal_prep_recipes TO authenticated;
GRANT ALL ON TABLE public.meal_prep_recipes TO service_role;
GRANT ALL ON TABLE public.meal_prep_tasks TO anon;
GRANT ALL ON TABLE public.meal_prep_tasks TO authenticated;
GRANT ALL ON TABLE public.meal_prep_tasks TO service_role;
GRANT ALL ON TABLE public.meal_preps TO anon;
GRANT ALL ON TABLE public.meal_preps TO authenticated;
GRANT ALL ON TABLE public.meal_preps TO service_role;
GRANT ALL ON TABLE public.pantry_items TO anon;
GRANT ALL ON TABLE public.pantry_items TO authenticated;
GRANT ALL ON TABLE public.pantry_items TO service_role;
GRANT ALL ON TABLE public.pets TO anon;
GRANT ALL ON TABLE public.pets TO authenticated;
GRANT ALL ON TABLE public.pets TO service_role;
GRANT ALL ON TABLE public.photos TO anon;
GRANT ALL ON TABLE public.photos TO authenticated;
GRANT ALL ON TABLE public.photos TO service_role;
GRANT ALL ON TABLE public.project_templates TO anon;
GRANT ALL ON TABLE public.project_templates TO authenticated;
GRANT ALL ON TABLE public.project_templates TO service_role;
GRANT ALL ON TABLE public.push_subscriptions TO anon;
GRANT ALL ON TABLE public.push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;
GRANT ALL ON TABLE public.recipes TO anon;
GRANT ALL ON TABLE public.recipes TO authenticated;
GRANT ALL ON TABLE public.recipes TO service_role;
GRANT ALL ON TABLE public.saved_filters TO anon;
GRANT ALL ON TABLE public.saved_filters TO authenticated;
GRANT ALL ON TABLE public.saved_filters TO service_role;
GRANT ALL ON TABLE public.shopping_items TO anon;
GRANT ALL ON TABLE public.shopping_items TO authenticated;
GRANT ALL ON TABLE public.shopping_items TO service_role;
GRANT ALL ON TABLE public.todo_buys TO authenticated;
GRANT ALL ON TABLE public.todo_buys TO service_role;
GRANT ALL ON TABLE public.todo_items TO authenticated;
GRANT ALL ON TABLE public.todo_items TO service_role;
GRANT ALL ON TABLE public.todos TO anon;
GRANT ALL ON TABLE public.todos TO authenticated;
GRANT ALL ON TABLE public.todos TO service_role;
GRANT ALL ON TABLE public.user_settings TO anon;
GRANT ALL ON TABLE public.user_settings TO authenticated;
GRANT ALL ON TABLE public.user_settings TO service_role;
GRANT ALL ON TABLE public.vehicles TO anon;
GRANT ALL ON TABLE public.vehicles TO authenticated;
GRANT ALL ON TABLE public.vehicles TO service_role;
GRANT ALL ON TABLE public.work_areas TO authenticated;
GRANT ALL ON TABLE public.work_areas TO service_role;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE ON TABLE public.work_card_activity TO authenticated;
GRANT ALL ON TABLE public.work_card_activity TO service_role;
GRANT ALL ON TABLE public.work_cards TO authenticated;
GRANT ALL ON TABLE public.work_cards TO service_role;
GRANT ALL ON TABLE public.work_checklist_items TO authenticated;
GRANT ALL ON TABLE public.work_checklist_items TO service_role;
GRANT ALL ON TABLE public.work_inbox TO authenticated;
GRANT ALL ON TABLE public.work_inbox TO service_role;
GRANT ALL ON TABLE public.work_links TO authenticated;
GRANT ALL ON TABLE public.work_links TO service_role;
GRANT ALL ON TABLE public.work_people TO authenticated;
GRANT ALL ON TABLE public.work_people TO service_role;
GRANT ALL ON TABLE public.work_todos TO authenticated;
GRANT ALL ON TABLE public.work_todos TO service_role;

grant execute on function public.person_one_id(), public.person_two_id(), public.app_url(), public.home_time_zone() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Photos and files: one private bucket, for the logged-in people only.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 26214400, array[
  'image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','application/pdf',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain','text/csv','text/markdown'
])
on conflict (id) do nothing;

create policy "Logged-in users can view photos" on storage.objects for select to authenticated using (bucket_id = 'photos');
create policy "Logged-in users can upload photos" on storage.objects for insert to authenticated with check (bucket_id = 'photos');
create policy "Logged-in users can delete photos" on storage.objects for delete to authenticated using (bucket_id = 'photos');

-- ---------------------------------------------------------------------------
-- Live updates: a change on one device shows on the other.
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.folders,
  public.cards,
  public.checklist_items,
  public.photos,
  public.maintenance_items,
  public.linked_calendars,
  public.vehicles,
  public.app_settings,
  public.pets,
  public.events,
  public.card_activity,
  public.user_settings,
  public.attachments,
  public.work_areas,
  public.work_people,
  public.work_cards,
  public.work_checklist_items,
  public.work_links,
  public.work_card_activity,
  public.chores,
  public.chore_checks,
  public.shopping_items,
  public.card_links,
  public.boards,
  public.board_cards,
  public.board_checklist_items,
  public.board_links,
  public.expenses,
  public.inbox_items,
  public.home_info,
  public.card_home_info,
  public.categories,
  public.card_categories,
  public.todos,
  public.work_todos,
  public.work_inbox,
  public.fin_settings,
  public.fin_people,
  public.fin_paystubs,
  public.fin_bills,
  public.fin_plan,
  public.fin_debts,
  public.fin_savings,
  public.fin_balance_log,
  public.recipes,
  public.meal_plan,
  public.grocery_items,
  public.pantry_items,
  public.todo_items,
  public.todo_buys,
  public.meal_preps,
  public.meal_prep_recipes,
  public.meal_prep_tasks,
  public.focus_records,
  public.habits,
  public.habit_checks,
  public.countdowns,
  public.card_comments,
  public.fin_bill_payments,
  public.freezer_items,
  public.grocery_stores,
  public.food_storage;

-- ---------------------------------------------------------------------------
-- Timed jobs.
-- ---------------------------------------------------------------------------
select cron.schedule('auto-archive-done-cards', '7 * * * *', 'select public.auto_archive_cards()');
select cron.schedule('auto-archive-done-work-cards', '37 * * * *', 'select public.work_auto_archive_cards()');
select cron.schedule('tagged-daily-notifications', '0 * * * *', 'select public.notify_tick()');
select cron.schedule('tagged-reminders', '*/5 * * * *', 'select public.reminder_tick()');

-- ---------------------------------------------------------------------------
-- What it starts with. Every number is a zero you change in the app.
-- ---------------------------------------------------------------------------
insert into public.app_settings (id) values (true) on conflict do nothing;
insert into public.user_settings (user_id)
  select id from auth.users where id in (public.person_one_id(), public.person_two_id()) on conflict do nothing;
insert into private.settings (key, value) values ('calendar_token', encode(extensions.gen_random_bytes(32), 'hex'));

insert into public.work_areas (name, color, position, emoji) values ('Team', 'blue', 1, '👷'), ('Shop', 'amber', 2, '🔧');
insert into public.work_people (name, initials, color, position) values ('Me', 'ME', 'blue', 1);

insert into public.fin_settings (id) values (1);
insert into public.fin_people (person, pay_type, annual_salary, frequency, first_payday, take_home) values
  ('one', 'salary', 0, 'biweekly', current_date, 0),
  ('two', 'salary', 0, 'biweekly', current_date, 0);
insert into public.fin_plan (category, monthly, color, position) values
  ('Groceries', 0, '#2A8256', 1), ('Gas', 0, '#C98A1A', 2), ('Personal care', 0, '#C2337A', 3), ('Car upkeep', 0, '#1A8580', 4),
  ('Home projects', 0, '#3E63D6', 5), ('Eating out', 0, '#B4500B', 6), ('Other', 0, '#8E8E96', 7);
insert into public.fin_savings (name, kind, position) values ('Emergency fund', 'emergency', 1), ('Yearly bills', 'yearly', 2);
