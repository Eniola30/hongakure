-- Run this once in your Supabase Dashboard -> SQL Editor -> New Query
-- Creates a private per-user sync table protected by Row-Level Security (RLS).

create table if not exists public.village_sync (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.village_sync enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update on table public.village_sync to authenticated;

drop policy if exists "Users can view their own sync data" on public.village_sync;
create policy "Users can view their own sync data"
  on public.village_sync for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own sync data" on public.village_sync;
create policy "Users can insert their own sync data"
  on public.village_sync for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own sync data" on public.village_sync;
create policy "Users can update their own sync data"
  on public.village_sync for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
