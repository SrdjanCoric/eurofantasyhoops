// The signed-in visitor's plan, read straight from Supabase with his own session. Only the table's
// row-level rules protect it: nothing that guards data trusts what this returns.
import { isPlan, type Plan } from "./access";
import { getSupabase } from "./supabase";

let asked: Promise<Plan | null> | null = null;

/**
 * The plan on the visitor's account row, or null when he is signed out, has no row, or the read
 * failed; a null plan keeps member blocks locked. Asked once per page load, however many blocks ask.
 */
export function visitorPlan(): Promise<Plan | null> {
  asked ??= readPlan();
  return asked;
}

async function readPlan(): Promise<Plan | null> {
  const client = getSupabase();
  if (client === null) return null;
  try {
    const supabase = await client;
    const { session } = (await supabase.auth.getSession()).data;
    if (session === null) return null;
    const { data, error } = await supabase.from("accounts").select("plan").eq("user_id", session.user.id).maybeSingle();
    return !error && isPlan(data?.plan) ? data.plan : null;
  } catch {
    return null;
  }
}
