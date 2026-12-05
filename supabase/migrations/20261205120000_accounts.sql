-- Accounts: one row per signed-in person, holding the plan he is on. Everyone starts on free.
-- Safe to run twice: every statement either checks first or replaces what it made before.
-- Applied by hand in the Supabase dashboard's SQL editor (see README.md, "Sign-in setup").

begin;

create table if not exists public.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'paid')),
  created_at timestamptz not null default now()
);

-- Row-level rules. A signed-in visitor may read his own row and nothing else; nobody may add,
-- change or delete a row through the site's public key. The dashboard is not bound by these rules.
alter table public.accounts enable row level security;

revoke all on table public.accounts from anon, authenticated;
grant select on table public.accounts to authenticated;

drop policy if exists "read own account" on public.accounts;
create policy "read own account" on public.accounts
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- The row is made by the database in the same step that creates the user, never by a browser.
-- The function runs with its owner's rights so it can write past the rules above; it does one
-- thing, adds a free row for the new user, and nobody may call it directly.
create or replace function public.add_account_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.accounts (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.add_account_for_new_user() from public, anon, authenticated;

drop trigger if exists add_account_for_new_user on auth.users;
create trigger add_account_for_new_user
  after insert on auth.users
  for each row execute function public.add_account_for_new_user();

-- Users made before this change (the test sign-ins) get their free row now.
insert into public.accounts (user_id)
  select id from auth.users
  on conflict (user_id) do nothing;

commit;
