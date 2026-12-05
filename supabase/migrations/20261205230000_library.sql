begin;

create table public.library_items (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  collection text not null check (collection in ('saved', 'follows', 'added')),
  item_id text not null check (char_length(item_id) between 1 and 128),
  present boolean not null default true,
  primary key (user_id, collection, item_id)
);

alter table public.library_items enable row level security;

revoke all on table public.library_items from anon, authenticated;
grant select, insert, update on table public.library_items to authenticated;

create policy "Read own library items"
  on public.library_items for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Add own library items"
  on public.library_items for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Change own library items"
  on public.library_items for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;
