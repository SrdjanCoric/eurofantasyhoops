// A locked block's member file, fetched in the browser from the function at /api/locked/<path> with
// the visitor's own session. The function decides; this only picks what the block shows. Nothing
// is fetched for a signed-out visitor or a plan that does not reach the block's level, and blocks
// that need the same file share one request.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { canSee, type BlockAccess } from "./access";
import { forgetAccount, visitorAccount } from "./account-plan";
import type { MemberState, MemberView } from "./member-state";
import { getSupabase } from "./supabase";

/** The address of a member file: its path under member/. */
export const lockedUrl = (file: string) => `/api/locked/${file}`;

type Answer = Extract<MemberState, { kind: "ready" | "not-in-plan" | "ended" | "empty" | "failed" }>;

const answers = new Map<string, Promise<Answer>>();
const ask = (file: string, token: string) =>
  fetch(lockedUrl(file), { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", credentials: "omit" });

/** Only the function's own 404 means "no data"; a 404 from a server without the function is a failure. */
async function isFunctionsOwnNotFound(answer: Response): Promise<boolean> {
  try {
    return (await answer.json())?.error === "not_found";
  } catch {
    return false;
  }
}

/** One request for `file`; on 401 the session is refreshed once and the request repeated once. */
async function fetchFile(supabase: SupabaseClient, file: string): Promise<Answer> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) return { kind: "failed" };
    const { session } = data;
    if (session === null) return { kind: "ended" };
    let answer = await ask(file, session.access_token);
    if (answer.status === 401) {
      const refreshed = await supabase.auth.refreshSession();
      if (refreshed.error?.name === "AuthRetryableFetchError") return { kind: "failed" };
      if (refreshed.error || !refreshed.data.session) return { kind: "ended" };
      answer = await ask(file, refreshed.data.session.access_token);
      if (answer.status === 401) return { kind: "ended" };
    }
    if (answer.status === 200) return { kind: "ready", data: await answer.json() };
    if (answer.status === 403) return { kind: "not-in-plan" };
    if (answer.status === 404) return (await isFunctionsOwnNotFound(answer)) ? { kind: "empty" } : { kind: "failed" };
    return { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

/** The shared answer for `file`; a failed one is forgotten so "Try again" asks afresh. */
function memberFile(supabase: SupabaseClient, file: string): Promise<Answer> {
  let asked = answers.get(file);
  if (!asked) {
    asked = fetchFile(supabase, file);
    answers.set(file, asked);
    void asked.then((a) => {
      if (a.kind === "failed" && answers.get(file) === asked) answers.delete(file);
    });
  }
  return asked;
}

/**
 * What the block for `file` shows. It starts as the built page draws it (signed out) and changes
 * once the browser finds a saved session: "Loading…" while the plan is read and the file fetched,
 * then the file or the reason there is none.
 */
export function useMemberFile(file: string, access: BlockAccess): MemberView {
  const [state, setState] = useState<MemberState>({ kind: "signed-out" });
  const [attempt, setAttempt] = useState(0);
  const [signIns, setSignIns] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const hadSession = useRef<boolean | null>(null);

  // A sign-in or sign-out, here or in another tab, starts the check again from a clean memory.
  useEffect(() => {
    const client = getSupabase();
    if (client === null) return;
    let stop: (() => void) | null = null;
    let live = true;
    client
      .then((supabase) => {
        if (!live) return;
        const { data } = supabase.auth.onAuthStateChange((_event, session) => {
          const has = session !== null;
          const changed = hadSession.current !== null && hadSession.current !== has;
          hadSession.current = has;
          if (!changed) return;
          answers.clear();
          forgetAccount();
          setSignIns((n) => n + 1);
        });
        stop = () => data.subscription.unsubscribe();
      })
      .catch(() => {});
    return () => {
      live = false;
      stop?.();
    };
  }, []);

  useEffect(() => {
    let live = true;
    const show = (next: MemberState) => live && setState(next);
    void (async () => {
      const client = getSupabase();
      if (client === null) return;
      let supabase: SupabaseClient;
      let session: Session | null;
      try {
        supabase = await client;
        const read = await supabase.auth.getSession();
        if (read.error) return show({ kind: "failed" });
        session = read.data.session;
      } catch {
        return;
      }
      if (session === null) return show({ kind: "signed-out" });
      show({ kind: "loading" });
      const account = await visitorAccount();
      if (account.kind === "signed-out") return show({ kind: "signed-out" });
      if (account.kind === "failed") return show({ kind: "failed" });
      if (!canSee(access.level, { signedIn: true, plan: account.plan })) return show({ kind: "not-in-plan" });
      show(await memberFile(supabase, file));
    })();
    return () => {
      live = false;
    };
  }, [file, access.level, attempt, signIns]);

  return { state, retry };
}
