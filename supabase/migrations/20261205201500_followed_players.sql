-- Followed players: one row per signed-in person and league player code, and the one way a person
-- deletes his own account. Safe to run twice: every statement either checks first or replaces what
-- it made before. Applied by hand in the Supabase dashboard's SQL editor (see README.md,
-- "Sign-in setup").

begin;

-- A row goes when its user goes, so deleting the user also deletes his follows.
create table if not exists public.followed_players (
  user_id uuid not null references auth.users (id) on delete cascade,
  player_code text not null check (player_code ~ '^[0-9A-Z]{1,16}$'),
  added_at timestamptz not null default now(),
  primary key (user_id, player_code)
);

-- Row-level rules. A signed-in visitor may read, add and delete his own rows and nobody else's;
-- nobody may change a row, and the public key alone may do nothing. The dashboard is not bound by
-- these rules.
alter table public.followed_players enable row level security;

revoke all on table public.followed_players from anon, authenticated;
grant select, insert, delete on table public.followed_players to authenticated;

drop policy if exists "read own follows" on public.followed_players;
create policy "read own follows" on public.followed_players
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "add own follows" on public.followed_players;
create policy "add own follows" on public.followed_players
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "remove own follows" on public.followed_players;
create policy "remove own follows" on public.followed_players
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Deleting an account. The function runs with its owner's rights so it can remove a user, which no
-- browser may do. It takes no argument: it removes only the user whose session called it, and
-- refuses a call with no signed-in user. Removing the user removes his sign-in links (Google and
-- email), his accounts row and his followed players with him.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from auth.users where id = caller;
end;
$$;

revoke all on function public.delete_my_account() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;

commit;
