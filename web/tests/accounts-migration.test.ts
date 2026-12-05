import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The rules themselves can only be proven in the hosted database (see README.md, "Sign-in setup");
// these checks keep the committed file from drifting away from them.
const MIGRATIONS = path.resolve(__dirname, "../../supabase/migrations");
const file = readdirSync(MIGRATIONS).find((f) => /^\d{14}_accounts\.sql$/.test(f));
const sql = file ? readFileSync(path.join(MIGRATIONS, file), "utf8") : "";
const statements = sql.replace(/--.*$/gm, "").toLowerCase();

describe("the accounts migration", () => {
  it("exists under supabase/migrations/", () => {
    expect(file).toBeDefined();
  });

  it("holds no key, password or user id", () => {
    expect(sql).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(sql).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}|sb_(secret|publishable)_|password|service.role/i);
  });

  it("turns row-level security on and lets signed-in visitors only read", () => {
    expect(statements).toContain("alter table public.accounts enable row level security;");
    expect(statements.match(/\bgrant\b[^;]*;/g)).toEqual(["grant select on table public.accounts to authenticated;"]);
    expect(statements.match(/create policy[^;]*;/g)).toEqual([
      expect.stringMatching(/on public\.accounts\s+for select to authenticated\s+using \(\(select auth\.uid\(\)\) = user_id\);$/),
    ]);
  });

  it("allows only free and paid, with free when not given", () => {
    expect(statements).toContain("plan text not null default 'free' check (plan in ('free', 'paid'))");
  });
});
