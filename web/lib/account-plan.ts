// The signed-in visitor's plan, read straight from Supabase with his own session. Only the table's
// row-level rules protect it: nothing that guards data trusts what this returns.
import { isPlan, type Plan } from "./access";
import { getSupabase } from "./supabase";

/** What the plan read found: no session, the plan on his row (null without a row or with an unknown plan), or no answer. */
export type AccountRead = { kind: "signed-out" } | { kind: "plan"; plan: Plan | null } | { kind: "failed" };

let read: Promise<AccountRead> | null = null;
let asked: Promise<Plan | null> | null = null;

/**
 * The visitor's account as the accounts table returns it for his own session. Asked once per page
 * load, however many blocks ask; a failed read is forgotten, so asking again tries again.
 */
export function visitorAccount(): Promise<AccountRead> {
  read ??= readAccount().then((result) => {
    if (result.kind === "failed") read = null;
    return result;
  });
  return read;
}

/** Drops the remembered account, so the next ask reads it again (after a sign-in or sign-out). */
export function forgetAccount() {
  read = null;
  asked = null;
}

/**
 * The plan on the visitor's account row, or null when he is signed out, has no row, or the read
 * failed; a null plan keeps member blocks locked. Asked once per page load, however many blocks ask.
 */
export function visitorPlan(): Promise<Plan | null> {
  asked ??= visitorAccount().then((result) => (result.kind === "plan" ? result.plan : null));
  return asked;
}

async function readAccount(): Promise<AccountRead> {
  const client = getSupabase();
  if (client === null) return { kind: "signed-out" };
  try {
    const supabase = await client;
    const { data: stored, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) return { kind: "failed" };
    const { session } = stored;
    if (session === null) return { kind: "signed-out" };
    const { data, error } = await supabase.from("accounts").select("plan").eq("user_id", session.user.id).maybeSingle();
    if (error) return { kind: "failed" };
    return { kind: "plan", plan: isPlan(data?.plan) ? data.plan : null };
  } catch {
    return { kind: "failed" };
  }
}
