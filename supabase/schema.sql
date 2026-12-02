-- One private JSON document per authenticated user.
-- Run this once in the Supabase SQL Editor for the project.
create table if not exists public.training_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);

alter table public.training_data enable row level security;

revoke all on public.training_data from public, anon;
grant select, insert, update on public.training_data to authenticated;

drop policy if exists "Users can read their own training data" on public.training_data;
create policy "Users can read their own training data"
  on public.training_data for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own training data" on public.training_data;
create policy "Users can create their own training data"
  on public.training_data for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own training data" on public.training_data;
create policy "Users can update their own training data"
  on public.training_data for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
