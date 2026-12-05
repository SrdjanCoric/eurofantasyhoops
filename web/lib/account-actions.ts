// What the /account/ page asks of Supabase, always with the visitor's own session and the public
// key: his accounts row, signing out of this browser, and deleting his account. The database's
// row-level rules and its delete function decide what is allowed; nothing here is trusted to.
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { isPlan, type Plan } from "./access";
import type { SignInStep } from "./account-page";
import { clearFollowed } from "./follow-sync";
import { getSupabase } from "./supabase";
import { forgetMode } from "./theme";

/** The visitor's accounts row; null fields when it cannot be read, there is none, or a value is not known. */
export type AccountRow = { plan: Plan | null; createdAt: string | null };

const NO_ROW: AccountRow = { plan: null, createdAt: null };

/** The page's client and its saved session, or null when signed out or sign-in is not set up. */
export async function currentSession(): Promise<{ supabase: SupabaseClient; session: Session } | null> {
  const client = getSupabase();
  if (client === null) return null;
  const supabase = await client;
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session === null) return null;
  return { supabase, session: data.session };
}

/** The steps that proved the current session, read by the client library from the session itself; empty when it cannot tell. */
export async function signInSteps(supabase: SupabaseClient): Promise<SignInStep[]> {
  try {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    // A custom token hook may give a bare method name instead of an entry with its time.
    return (data?.currentAuthenticationMethods ?? []).flatMap((step): SignInStep[] =>
      typeof step === "string" ? [{ method: step }] : typeof step?.method === "string" ? [step] : [],
    );
  } catch {
    return [];
  }
}

/** Plan and "member since" from the visitor's own accounts row. */
export async function readAccountRow(supabase: SupabaseClient, userId: string): Promise<AccountRow> {
  try {
    const { data, error } = await supabase.from("accounts").select("plan,created_at").eq("user_id", userId).maybeSingle();
    if (error || data === null) return NO_ROW;
    return {
      plan: isPlan(data.plan) ? data.plan : null,
      createdAt: typeof data.created_at === "string" ? data.created_at : null,
    };
  } catch {
    return NO_ROW;
  }
}

/**
 * Ends the session in this browser only (other devices stay signed in) and empties the browser's
 * followed list. The theme stays.
 */
export async function signOutHere(supabase: SupabaseClient) {
  // "local" removes the session from this browser before asking the server, so it never waits on the network.
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  clearFollowed();
}

/**
 * Deletes the visitor's account through the database function that removes only the user whose
 * session calls it; it is sent no user id. On success this browser's session, followed list and
 * theme are cleared too. Whether the account was deleted.
 */
export async function deleteAccount(supabase: SupabaseClient): Promise<boolean> {
  try {
    const { error } = await supabase.rpc("delete_my_account");
    if (error) return false;
  } catch {
    return false;
  }
  await signOutHere(supabase);
  forgetMode();
  return true;
}
