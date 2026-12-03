-- Shared, password-question gated workbench storage.
-- Run in the Supabase SQL Editor before deploying the workbench Edge Function.

create table if not exists public.shared_workbench (
  id integer primary key check (id = 1),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);

-- A new shared workbench starts blank. Existing per-user training_data is left intact.
insert into public.shared_workbench (id, data, revision)
values (1, '{"brands":[],"models":[],"events":[],"zoom":"auto","px":5,"view":"all","catVisible":false,"itemVisible":false}'::jsonb, 1)
on conflict (id) do nothing;

alter table public.shared_workbench enable row level security;
revoke all on public.shared_workbench from public, anon, authenticated;
grant select, update on public.shared_workbench to service_role;

-- Store only a keyed digest of the caller network address, never the address itself.
create table if not exists public.workbench_login_attempts (
  fingerprint_hash text primary key check (length(fingerprint_hash) = 64),
  window_started_at timestamptz not null,
  attempts integer not null check (attempts > 0)
);
alter table public.workbench_login_attempts enable row level security;
revoke all on public.workbench_login_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.workbench_login_attempts to service_role;

-- Only a hash of each short-lived bearer token is stored in the database.
create table if not exists public.workbench_access_tokens (
  token_hash text primary key check (length(token_hash) = 64),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.workbench_access_tokens enable row level security;
revoke all on public.workbench_access_tokens from public, anon, authenticated;
grant select, insert on public.workbench_access_tokens to service_role;

create or replace function public.consume_workbench_attempt(p_fingerprint_hash text)
returns table (allowed boolean, attempts_left integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_attempts integer;
begin
  insert into public.workbench_login_attempts as stored (fingerprint_hash, window_started_at, attempts)
  values (p_fingerprint_hash, now(), 1)
  on conflict (fingerprint_hash) do update
  set window_started_at = case
        when stored.window_started_at <= now() - interval '15 minutes' then now()
        else stored.window_started_at
      end,
      attempts = case
        when stored.window_started_at <= now() - interval '15 minutes' then 1
        else stored.attempts + 1
      end
  returning stored.attempts into current_attempts;

  return query select current_attempts <= 10, greatest(0, 10 - current_attempts);
end;
$$;

create or replace function public.clear_workbench_attempt(p_fingerprint_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.workbench_login_attempts where fingerprint_hash = p_fingerprint_hash;
$$;

revoke all on function public.consume_workbench_attempt(text) from public, anon, authenticated;
revoke all on function public.clear_workbench_attempt(text) from public, anon, authenticated;
grant execute on function public.consume_workbench_attempt(text) to service_role;
grant execute on function public.clear_workbench_attempt(text) to service_role;
