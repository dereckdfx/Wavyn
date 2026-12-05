begin;

create table public.last_played (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  track_id text not null check (track_id ~ '^[0-9A-Za-z]{22}$'),
  listened_at timestamptz not null
);

alter table public.last_played enable row level security;
revoke all on table public.last_played from anon, authenticated;
grant select, insert, update on table public.last_played to authenticated;

create policy "Read own last played"
  on public.last_played for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Create own last played"
  on public.last_played for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Update own last played"
  on public.last_played for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create function public.save_last_played(p_track_id text, p_listened_at timestamptz)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.last_played (track_id, listened_at)
  values (p_track_id, least(p_listened_at, now()))
  on conflict (user_id) do update
    set track_id = excluded.track_id, listened_at = excluded.listened_at
    where last_played.listened_at <= excluded.listened_at;
$$;

revoke all on function public.save_last_played(text, timestamptz) from public, anon;
grant execute on function public.save_last_played(text, timestamptz) to authenticated;

commit;
