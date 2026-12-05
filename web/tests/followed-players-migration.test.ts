import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The rules themselves can only be proven in the hosted database (see README.md, "Sign-in setup");
// these checks keep the committed file from drifting away from them.
const MIGRATIONS = path.resolve(__dirname, "../../supabase/migrations");
const files = readdirSync(MIGRATIONS).sort();
const file = files.find((f) => /^\d{14}_followed_players\.sql$/.test(f));
const sql = file ? readFileSync(path.join(MIGRATIONS, file), "utf8") : "";
const statements = sql.replace(/--.*$/gm, "").toLowerCase().replace(/\s+/g, " ");

const OWN = "((select auth.uid()) = user_id)";

describe("the followed players migration", () => {
  it("exists under supabase/migrations/, after the accounts migration", () => {
    expect(file).toBeDefined();
    expect(files.indexOf(file!)).toBeGreaterThan(files.findIndex((f) => f.endsWith("_accounts.sql")));
  });

  it("holds no key, password or user id", () => {
    expect(sql).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(sql).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}|sb_(secret|publishable)_|password|service.role/i);
  });

  it("is safe to run twice", () => {
    expect(statements).toContain("create table if not exists public.followed_players");
    const policies = statements.match(/create policy "([^"]+)"/g) ?? [];
    for (const policy of policies) {
      const name = policy.slice("create policy ".length);
      expect(statements).toContain(`drop policy if exists ${name} on public.followed_players;`);
    }
    expect(statements).toContain("create or replace function public.delete_my_account()");
    expect(statements).toMatch(/^ ?begin;.*commit; ?$/);
  });

  it("keeps one row per user and player code, with the time it was added, removed with the user", () => {
    expect(statements).toContain("user_id uuid not null references auth.users (id) on delete cascade");
    expect(statements).toContain("added_at timestamptz not null default now()");
    expect(statements).toContain("primary key (user_id, player_code)");
  });

  it("turns row-level security on and lets signed-in visitors only read, add and delete their own rows", () => {
    expect(statements).toContain("alter table public.followed_players enable row level security;");
    expect(statements).toContain("revoke all on table public.followed_players from anon, authenticated;");
    expect(statements.match(/\bgrant\b[^;]*on table[^;]*;/g)).toEqual(["grant select, insert, delete on table public.followed_players to authenticated;"]);
    expect(statements.match(/create policy[^;]*;/g)).toEqual([
      `create policy "read own follows" on public.followed_players for select to authenticated using ${OWN};`,
      `create policy "add own follows" on public.followed_players for insert to authenticated with check ${OWN};`,
      `create policy "remove own follows" on public.followed_players for delete to authenticated using ${OWN};`,
    ]);
  });

  it("deletes only the calling user, takes no user id, and refuses a signed-out call", () => {
    const body = /create or replace function public\.delete_my_account\(\)(.*?)\$\$;/.exec(statements)?.[1] ?? "";
    expect(body).toContain("security definer");
    expect(body).toContain("set search_path = ''");
    expect(body).toContain("caller uuid := (select auth.uid());");
    expect(body).toContain("if caller is null then raise exception");
    expect(body.match(/delete from [^;]*;/g)).toEqual(["delete from auth.users where id = caller;"]);
    expect(statements).toContain("revoke all on function public.delete_my_account() from public, anon, authenticated;");
    expect(statements.match(/grant execute[^;]*;/g)).toEqual(["grant execute on function public.delete_my_account() to authenticated;"]);
  });
});

describe("the followed players limit migration", () => {
  const name = files.find((f) => /^\d{14}_followed_players_limit\.sql$/.test(f));
  const limit = name ? readFileSync(path.join(MIGRATIONS, name), "utf8") : "";
  const text = limit.replace(/--.*$/gm, "").toLowerCase().replace(/\s+/g, " ");

  it("is a separate file after the followed players migration", () => {
    expect(name).toBeDefined();
    expect(files.indexOf(name!)).toBeGreaterThan(files.indexOf(file!));
  });

  it("is safe to run twice", () => {
    expect(text).toContain("create or replace function public.limit_followed_players()");
    expect(text).toContain("drop trigger if exists limit_followed_players on public.followed_players;");
    expect(text).toMatch(/^ ?begin;.*commit; ?$/);
  });

  it("refuses a 101st row for the same user with the limit error code, before the insert", () => {
    expect(text).toContain("before insert on public.followed_players for each row");
    expect(text).toContain(">= 100 then raise exception 'you can follow up to 100 players.' using errcode = '54000'");
    expect(text).toContain("pg_advisory_xact_lock");
  });

  it("lets a code the user already holds through, so a re-sent follow is ignored as before", () => {
    expect(text).toMatch(/if exists \( select 1 from public\.followed_players where user_id = new\.user_id and player_code = new\.player_code \) then return new;/);
  });
});
