// The followed players of a signed-in visitor, kept on his account in the followed_players table
// and copied into the browser's list (efh-follow, lib/follow.ts), which every star reads. Signed
// out, the browser's list is the only one. Only the table's row-level rules protect the account's
// list: each call here goes straight to Supabase with the visitor's own session.
import type { SupabaseClient } from "@supabase/supabase-js";
import { FOLLOW_KEY, readFollowed, writeFollowed } from "./follow";
import { getSupabase } from "./supabase";
import type { FollowSyncer } from "./use-followed";

/** Set while the browser's list still has to be joined to the account's after a sign-in. */
export const UNMERGED_KEY = "efh-follow-unmerged";

/** The league player codes the table accepts; anything else in a browser's list is never written. */
const isPlayerCode = (code: string) => /^[0-9A-Z]{1,16}$/.test(code);

/** How long a merge after sign-in may take before the visitor is sent on and it waits for the next page. */
const MERGE_WAIT_MS = 8000;

/** The database's error code for a follow the account's cap of 100 refuses (see the followed_players_limit migration). */
const LIMIT_CODE = "54000";

/** The most players one account may follow; the database enforces it, this only sizes a partial merge. */
const MAX_FOLLOWED = 100;

type SignedIn = { supabase: SupabaseClient; userId: string };

/** The page's client and the user of the saved session, or null when signed out or sign-in is not set up. */
async function signedIn(): Promise<SignedIn | null> {
  const client = getSupabase();
  if (client === null) return null;
  const supabase = await client;
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session === null) return null;
  return { supabase, userId: data.session.user.id };
}

/** The account's list, oldest first, or null when it cannot be read. */
async function readAccount({ supabase, userId }: SignedIn): Promise<string[] | null> {
  const { data, error } = await supabase
    .from("followed_players")
    .select("player_code")
    .eq("user_id", userId)
    .order("added_at", { ascending: true })
    .order("player_code", { ascending: true });
  if (error || !Array.isArray(data)) return null;
  return data.map((row: { player_code: string }) => row.player_code);
}

/** Adds the codes the account does not hold yet; a code it holds is left as it is. Whether it was written, or "full" at the cap. */
async function addToAccount({ supabase, userId }: SignedIn, codes: string[]): Promise<boolean | "full"> {
  const rows = codes.filter(isPlayerCode).map((player_code) => ({ user_id: userId, player_code }));
  if (rows.length === 0) return true;
  const { error } = await supabase.from("followed_players").upsert(rows, { onConflict: "user_id,player_code", ignoreDuplicates: true });
  if (error?.code === LIMIT_CODE) return "full";
  return !error;
}

async function removeFromAccount({ supabase, userId }: SignedIn, code: string): Promise<boolean> {
  const { error } = await supabase.from("followed_players").delete().eq("user_id", userId).eq("player_code", code);
  return !error;
}

const failed = () => false;

function setMark(on: boolean) {
  try {
    if (on) window.localStorage.setItem(UNMERGED_KEY, "1");
    else window.localStorage.removeItem(UNMERGED_KEY);
  } catch {
    // No storage: there is no browser list to carry over either.
  }
}

function hasMark(): boolean {
  try {
    return window.localStorage.getItem(UNMERGED_KEY) !== null;
  } catch {
    return false;
  }
}

/** The account's list becomes the browser's; a list that cannot be read leaves the browser's as it was. */
async function replace(user: SignedIn) {
  const codes = await readAccount(user).catch(() => null);
  if (codes !== null) writeFollowed(codes);
}

/** One statement past the cap writes nothing, so the browser's new codes are sent only as far as the room left goes. */
async function fillRoom(user: SignedIn, codes: string[]): Promise<boolean | "full"> {
  const held = await readAccount(user);
  if (held === null) return false;
  const have = new Set(held);
  const fresh = [...new Set(codes.filter(isPlayerCode))].filter((code) => !have.has(code));
  const written = await addToAccount(user, fresh.slice(0, Math.max(0, MAX_FOLLOWED - held.length)));
  return written === "full" ? true : written;
}

/**
 * Joins the browser's list to the account's: every browser code the account lacks is added and
 * nothing is removed from either; past the cap, as many as fit are added. Then the account's list replaces the browser's. A join that
 * cannot be written leaves the browser's list as it was and marks it, so the next page load tries.
 */
async function merge(user: SignedIn) {
  const codes = readFollowed();
  let written = await addToAccount(user, codes).catch(failed);
  if (written === "full") written = await fillRoom(user, codes).catch(failed);
  // At the cap a retry could never succeed, so the account's list wins instead of retrying forever.
  setMark(written === false);
  if (written !== false) await replace(user);
}

let loaded: Promise<void> | null = null;

/**
 * The page-load step for a signed-in visitor: the account's list replaces the browser's, or, when
 * a merge after sign-in could not be written, the merge is done instead. Runs once per page load,
 * however many parts of the page ask, and never on /login/, which merges itself when a sign-in
 * completes there. Never fails: a list that cannot be read leaves the browser's as it was.
 */
export function syncFollowed(): Promise<void> {
  loaded ??= (async () => {
    if (window.location.pathname.startsWith("/login")) return;
    const user = await signedIn();
    if (user === null) return;
    await (hasMark() ? merge(user) : replace(user));
  })().catch(() => {});
  return loaded;
}

/** Drops the remembered page-load step, so the next ask runs it again. */
export function forgetFollowSync() {
  loaded = null;
}

/**
 * The merge, once, when a sign-in completes on /login/: called before the visitor is sent on. Never
 * fails and never holds him longer than a few seconds; an unfinished merge waits for the next page.
 */
export async function mergeAfterSignIn(): Promise<void> {
  const run = (async () => {
    const user = await signedIn();
    if (user !== null) await merge(user);
  })().catch(() => setMark(true));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      if (readFollowed().length > 0) setMark(true);
      resolve();
    }, MERGE_WAIT_MS);
  });
  await Promise.race([run, wait]);
  clearTimeout(timer);
}

/**
 * Writes one star press to the account when signed in. True when it was saved there or there is no
 * account to save it to (signed out: the browser's list is the only one); false when the write failed;
 * "full" when the account already follows the most it may.
 */
export async function saveFollow(code: string, following: boolean): Promise<boolean | "full"> {
  const user = await signedIn().catch(() => null);
  if (user === null) return true;
  return (following ? addToAccount(user, [code]) : removeFromAccount(user, code)).catch(failed);
}

/** Stars that keep a signed-in visitor's account in step: what the account page hands useFollowed. */
export const ACCOUNT_SYNC: FollowSyncer = { syncFollowed, saveFollow };

/** Empties the browser's list on sign-out, so the next person on this browser does not inherit it. */
export function clearFollowed() {
  setMark(false);
  try {
    window.localStorage.removeItem(FOLLOW_KEY);
  } catch {
    // No storage: nothing was kept.
  }
}
