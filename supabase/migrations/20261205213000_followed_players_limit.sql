-- Followed players: at most 100 per account, so no one can fill the table with made-up codes. Safe
-- to run twice. Applied by hand in the Supabase dashboard's SQL editor (see README.md, "Sign-in
-- setup"). The limit holds for every insert, the dashboard's and the owner's included.

begin;

-- A follow the account already holds passes (the site's merge re-sends such codes and ignores them).
-- The per-user lock makes two inserts at once count one after the other.
create or replace function public.limit_followed_players()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  if exists (
    select 1 from public.followed_players
    where user_id = new.user_id and player_code = new.player_code
  ) then
    return new;
  end if;
  if (select count(*) from public.followed_players where user_id = new.user_id) >= 100 then
    raise exception 'You can follow up to 100 players.' using errcode = '54000';
  end if;
  return new;
end;
$$;

drop trigger if exists limit_followed_players on public.followed_players;
create trigger limit_followed_players
  before insert on public.followed_players
  for each row execute function public.limit_followed_players();

commit;
