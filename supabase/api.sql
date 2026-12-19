-- Voice free — API keys (run once in Supabase: SQL Editor → New query → paste → Run; safe to run again).
-- Also included at the end of schema.sql.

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
