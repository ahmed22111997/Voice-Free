-- Voice free — Supabase setup. Run once: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Safe to run again: it only creates what is missing and replaces functions/policies.
-- Works on a project that already has a "profiles" table (e.g. from a Supabase template): missing
-- columns are added, and that table's old access rules are replaced by the ones below.

-- ---------- plans ----------
-- Each account has a plan. Free accounts have limits; paid plans are set later by the payment
-- webhook (with the service key). Users can read their plan but never change it.
create table if not exists public.plans (
  id text primary key,
  max_projects int,          -- null = unlimited
  max_storage_mb int         -- null = unlimited
);
-- max_storage_mb counts audio files only. When it is reached (or the whole site's storage is
-- nearly full), projects are still saved with their text, settings and subtitles, without audio.
insert into public.plans (id, max_projects, max_storage_mb) values
  ('free', 500, 100),
  ('pro', null, 5000)
on conflict (id) do nothing;
-- older setup: projects without audio take almost no space, so free accounts keep many more
update public.plans set max_projects = 500 where id = 'free' and max_projects = 20;

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text,
  plan text not null default 'free' references public.plans(id),
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists plan text not null default 'free' references public.plans(id);
alter table public.profiles add column if not exists created_at timestamptz not null default now();

-- The plan can only be changed by the server (service key) or from the dashboard, never from the browser
create or replace function public.protect_plan() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' and new.plan is distinct from 'free' then raise exception 'PLAN_READ_ONLY'; end if;
    if tg_op = 'UPDATE' and new.plan is distinct from old.plan then raise exception 'PLAN_READ_ONLY'; end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_protect_plan on public.profiles;
create trigger profiles_protect_plan before insert or update on public.profiles
  for each row execute function public.protect_plan();

-- create a profile for every new account
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
-- accounts made before this script ran
insert into public.profiles (id, email) select id, email from auth.users on conflict (id) do nothing;
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

-- ---------- projects ----------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null default '',
  text text not null,
  voice text,                 -- voice id, or the speakers' names for a dialogue
  locale text,
  settings jsonb not null default '{}'::jsonb,   -- rate, pitch, volume, dialogue voices…
  cues jsonb not null default '[]'::jsonb,       -- subtitles [[start, end, text, speaker?]]
  audio_path text,            -- file in the "audio" storage bucket: <user id>/<project id>.<ext>
  ext text,
  size bigint not null default 0,
  duration real not null default 0,
  dialog boolean not null default false,
  music boolean not null default false,
  speakers jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- in case a "projects" table already existed: add any missing columns
alter table public.projects add column if not exists user_id uuid default auth.uid() references auth.users on delete cascade;
alter table public.projects add column if not exists title text not null default '';
alter table public.projects add column if not exists text text not null default '';
alter table public.projects add column if not exists voice text;
alter table public.projects add column if not exists locale text;
alter table public.projects add column if not exists settings jsonb not null default '{}'::jsonb;
alter table public.projects add column if not exists cues jsonb not null default '[]'::jsonb;
alter table public.projects add column if not exists audio_path text;
alter table public.projects add column if not exists ext text;
alter table public.projects add column if not exists size bigint not null default 0;
alter table public.projects add column if not exists duration real not null default 0;
alter table public.projects add column if not exists dialog boolean not null default false;
alter table public.projects add column if not exists music boolean not null default false;
alter table public.projects add column if not exists speakers jsonb not null default '[]'::jsonb;
alter table public.projects add column if not exists created_at timestamptz not null default now();
alter table public.projects add column if not exists updated_at timestamptz not null default now();
create index if not exists projects_user_created on public.projects (user_id, created_at desc);

-- plan limits, checked by the database so they cannot be skipped from the browser
create or replace function public.check_project_limits() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p public.plans;
  n int;
  used bigint;
begin
  select pl.* into p from public.profiles pr join public.plans pl on pl.id = pr.plan where pr.id = new.user_id;
  if p.id is null then select * into p from public.plans where id = 'free'; end if;
  if tg_op = 'INSERT' and p.max_projects is not null then
    select count(*) into n from public.projects where user_id = new.user_id;
    if n >= p.max_projects then raise exception 'PROJECT_LIMIT' using hint = p.max_projects::text; end if;
  end if;
  if new.audio_path is null then
    new.size := 0;            -- a project without audio takes no file space
  else
    if p.max_storage_mb is not null then
      select coalesce(sum(size), 0) into used from public.projects
        where user_id = new.user_id and id <> new.id and audio_path is not null;
      if used + new.size > p.max_storage_mb::bigint * 1024 * 1024 then
        raise exception 'STORAGE_LIMIT' using hint = p.max_storage_mb::text;
      end if;
    end if;
    -- the free Supabase plan has 1 GB of file storage for the whole site: keep audio under 900 MB
    select coalesce(sum(size), 0) into used from public.projects where id <> new.id and audio_path is not null;
    if used + new.size > 900::bigint * 1024 * 1024 then
      raise exception 'SITE_STORAGE_FULL';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists projects_limits on public.projects;
create trigger projects_limits before insert or update on public.projects
  for each row execute function public.check_project_limits();

-- ---------- table access for the site ----------
-- New Supabase projects don't give the site's roles access to new tables automatically.
-- These grants let requests reach the tables; the row-level security rules below decide which rows.
grant usage on schema public to anon, authenticated;
grant select on public.plans to anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.projects to authenticated;

-- ---------- row level security: everyone sees only their own data ----------
alter table public.plans enable row level security;
alter table public.profiles enable row level security;
alter table public.projects enable row level security;

-- remove every older rule on these tables (a template's "everyone can see profiles" or
-- "users can update their profile" would expose emails or let users change their own plan)
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('plans', 'profiles', 'projects') loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

drop policy if exists "plans are readable" on public.plans;
create policy "plans are readable" on public.plans for select using (true);

drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select using (auth.uid() = id);

drop policy if exists "read own projects" on public.projects;
create policy "read own projects" on public.projects for select using (auth.uid() = user_id);
drop policy if exists "add own projects" on public.projects;
create policy "add own projects" on public.projects for insert with check (auth.uid() = user_id);
drop policy if exists "edit own projects" on public.projects;
create policy "edit own projects" on public.projects for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "delete own projects" on public.projects;
create policy "delete own projects" on public.projects for delete using (auth.uid() = user_id);

-- ---------- audio files (private bucket, one folder per user) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('audio', 'audio', false, 52428800, array['audio/mpeg', 'audio/wav'])  -- 50 MB per file (the free plan's maximum)
on conflict (id) do nothing;

drop policy if exists "read own audio" on storage.objects;
create policy "read own audio" on storage.objects for select
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "upload own audio" on storage.objects;
create policy "upload own audio" on storage.objects for insert
  with check (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "replace own audio" on storage.objects;
create policy "replace own audio" on storage.objects for update
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "delete own audio" on storage.objects;
create policy "delete own audio" on storage.objects for delete
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- delete my account ----------
-- Called from Account settings after the site has removed the user's audio files.
-- really = false only checks that the function is installed (nothing is deleted).
create or replace function public.delete_my_account(really boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'NOT_LOGGED_IN'; end if;
  if not really then return false; end if;
  delete from public.projects where user_id = uid;
  delete from public.profiles where id = uid;
  delete from auth.users where id = uid;
  return true;
end $$;
revoke all on function public.delete_my_account(boolean) from public, anon;
grant execute on function public.delete_my_account(boolean) to authenticated;

-- ---------- API keys ----------
-- daily characters per plan for the API (null = unlimited)
alter table public.plans add column if not exists api_chars_per_day int;
update public.plans set api_chars_per_day = 20000 where id = 'free' and api_chars_per_day is null;
update public.plans set api_chars_per_day = 1000000 where id = 'pro' and api_chars_per_day is null;

-- keys: only a hash is stored; the key itself is shown once when it is created
create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null default '',
  key_hash text not null unique,
  prefix text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create table if not exists public.api_usage (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  chars int not null default 0,
  requests int not null default 0,
  primary key (user_id, day)
);
alter table public.api_keys enable row level security;
alter table public.api_usage enable row level security;
drop policy if exists "read own api keys" on public.api_keys;
create policy "read own api keys" on public.api_keys for select using (auth.uid() = user_id);
drop policy if exists "delete own api keys" on public.api_keys;
create policy "delete own api keys" on public.api_keys for delete using (auth.uid() = user_id);
drop policy if exists "read own api usage" on public.api_usage;
create policy "read own api usage" on public.api_usage for select using (auth.uid() = user_id);
grant select, delete on public.api_keys to authenticated;
grant select on public.api_usage to authenticated;

-- create a key (at most 5 per account); returns the key, which is never stored
create or replace function public.create_api_key(p_name text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); k text;
begin
  if uid is null then raise exception 'NOT_LOGGED_IN'; end if;
  if (select count(*) from public.api_keys where user_id = uid) >= 5 then raise exception 'API_KEY_LIMIT' using hint = '5'; end if;
  k := 'vf_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.api_keys (user_id, name, key_hash, prefix)
    values (uid, left(coalesce(p_name, ''), 60), encode(sha256(convert_to(k, 'UTF8')), 'hex'), left(k, 11));
  return k;
end $$;
revoke all on function public.create_api_key(text) from public, anon;
grant execute on function public.create_api_key(text) to authenticated;

-- the plan's daily limit for a user
create or replace function public.api_daily_limit(uid uuid) returns int
language sql stable security definer set search_path = '' as $$
  -- the user's plan (null = unlimited); free when there is no profile
  select case when pl.id is null then (select api_chars_per_day from public.plans where id = 'free') else pl.api_chars_per_day end
  from (select 1) one left join public.profiles pr on pr.id = uid left join public.plans pl on pl.id = pr.plan
$$;
revoke all on function public.api_daily_limit(uuid) from public, anon, authenticated;

-- used by the API: checks a key and counts characters (all or nothing)
create or replace function public.api_use(p_key text, p_chars int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare kid uuid; uid uuid; lim int; used int;
begin
  if p_chars is null or p_chars < 1 or p_chars > 5000 then raise exception 'API_BAD_REQUEST'; end if;
  select id, user_id into kid, uid from public.api_keys where key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if kid is null then raise exception 'API_KEY_INVALID'; end if;
  lim := public.api_daily_limit(uid);
  insert into public.api_usage (user_id, day) values (uid, current_date) on conflict do nothing;
  update public.api_usage set chars = chars + p_chars, requests = requests + 1
    where user_id = uid and day = current_date and (lim is null or chars + p_chars <= lim)
    returning chars into used;
  if used is null then raise exception 'API_DAILY_LIMIT' using hint = lim::text; end if;
  update public.api_keys set last_used_at = now() where id = kid;
  return jsonb_build_object('used', used, 'limit', lim, 'remaining', case when lim is null then null else lim - used end);
end $$;
-- used by the API: today's usage for a key, without counting anything
create or replace function public.api_info(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid; lim int; used int;
begin
  select user_id into uid from public.api_keys where key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if uid is null then raise exception 'API_KEY_INVALID'; end if;
  lim := public.api_daily_limit(uid);
  select coalesce((select chars from public.api_usage where user_id = uid and day = current_date), 0) into used;
  return jsonb_build_object('used', used, 'limit', lim, 'remaining', case when lim is null then null else greatest(lim - used, 0) end);
end $$;
revoke all on function public.api_use(text, int) from public;
revoke all on function public.api_info(text) from public;
grant execute on function public.api_use(text, int) to anon, authenticated;
grant execute on function public.api_info(text) to anon, authenticated;
