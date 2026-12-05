"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import FollowSaveError from "@/components/FollowSaveError";
import PlayerPhoto from "@/components/PlayerPhoto";
import { currentSession, deleteAccount, readAccountRow, signInSteps, signOutHere, type AccountRow } from "@/lib/account-actions";
import { creditsText, followedRows, memberSince, planLine, signInMethod, type FollowPlayer } from "@/lib/account-page";
import { ACCOUNT_SYNC } from "@/lib/follow-sync";
import { leavePage } from "@/lib/login";
import { currentMode, setMode, type Mode } from "@/lib/theme";
import { useFollowed } from "@/lib/use-followed";

/** Where a visitor without a session goes: the sign-in page, coming back here. */
export const SIGN_IN = "/login/?next=/account/";

type Visitor = { supabase: SupabaseClient; email: string; method: string; row: AccountRow };

/** The card the built page shows, and the page shows until a signed-in visitor's details are read. */
function SignInCard() {
  return (
    <section className="card acct-gate">
      <p>Sign in to see your account.</p>
      <a className="btn" href={SIGN_IN}>
        Sign in
      </a>
    </section>
  );
}

function Detail({ label, value, note }: { label: string; value: string; note?: string | null }) {
  return (
    <div className="kv">
      <span className="k">{label}</span>
      <span className="v">{value}</span>
      {note && <span className="small muted">{note}</span>}
    </div>
  );
}

function SignInDetails({ visitor }: { visitor: Visitor }) {
  const plan = planLine(visitor.row.plan);
  return (
    <section className="card">
      <div className="ch">
        <h2 className="ct">Sign-in details</h2>
        <span className="pill st-exp">Signed in</span>
      </div>
      <Detail label="Email" value={visitor.email} />
      <Detail label="Sign-in method" value={visitor.method} note="no password" />
      <Detail label="Member since" value={memberSince(visitor.row.createdAt)} />
      <Detail label="Plan" value={plan.value} note={plan.note} />
    </section>
  );
}

/**
 * The followed list as it stood when the page loaded. Pressing a star changes it at once; the row
 * stays, dimmed, until the page is reloaded.
 */
function FollowedPlayers({ rows, codes, toggle }: { rows: FollowPlayer[]; codes: string[]; toggle: (code: string) => void }) {
  const on = new Set(codes);
  const count = rows.filter((p) => on.has(p.code)).length;
  return (
    <section className="card">
      <div className="ch">
        <h2 className="ct">Followed players</h2>
        <span className="cnt">{count}</span>
      </div>
      <div className="list">
        {rows.map((p) => {
          const followed = on.has(p.code);
          return (
            <div className={followed ? "lr" : "lr off"} key={p.code}>
              <button
                className="starbtn"
                type="button"
                aria-pressed={followed}
                aria-label={`Stop following ${p.name}`}
                title="Stop following"
                onClick={() => toggle(p.code)}
              >
                {followed ? "★" : "☆"}
              </button>
              <PlayerPhoto name={p.name} src={p.photo} />
              <a className="nm" href={p.href}>
                {p.name}
              </a>
              {p.position && <span className="mt">{p.position}</span>}
              <ClubCrest abbreviation={p.abbr} src={p.crest} size="sm" />
              <span className="mt">{p.abbr}</span>
              <span className="val">{creditsText(p.credits)}</span>
            </div>
          );
        })}
      </div>
      {rows.length === 0 ? (
        <p className="empty">
          You do not follow anyone yet. Click a star next to a player in the <a href="/#all-players">player table</a>.
        </p>
      ) : (
        <p className="foot">Tap the star to stop following a player.</p>
      )}
    </section>
  );
}

/** The page's mode, following the header's button as well as this card's. */
function useMode(): Mode {
  // The card is drawn only in the browser, after load, so it can start from the page's mode.
  const [mode, setShown] = useState<Mode>(() => currentMode());
  useEffect(() => {
    const root = document.documentElement;
    setShown(currentMode(root));
    const watch = new MutationObserver(() => setShown(currentMode(root)));
    watch.observe(root, { attributes: true, attributeFilter: ["data-mode"] });
    return () => watch.disconnect();
  }, []);
  return mode;
}

function Theme() {
  const mode = useMode();
  const choice = (value: Mode, label: string) => (
    <button type="button" aria-pressed={mode === value} onClick={() => setMode(value)}>
      {label}
    </button>
  );
  return (
    <section className="card">
      <div className="ch">
        <h2 className="ct">Theme</h2>
        <span className="cs">saved on this device</span>
      </div>
      <div className="seg" role="group" aria-label="Theme">
        {choice("dark", "Dark")}
        {choice("light", "Light")}
      </div>
      <p className="foot">Dark is the default. You can also switch with the sun button at the top of every page.</p>
    </section>
  );
}

function ThisDevice({ supabase }: { supabase: SupabaseClient }) {
  const [busy, setBusy] = useState(false);
  async function signOut() {
    setBusy(true);
    await signOutHere(supabase);
    leavePage("/login/");
  }
  return (
    <section className="card">
      <div className="ch">
        <h2 className="ct">This device</h2>
      </div>
      <div className="kv device">
        <span className="v">You are signed in on this device.</span>
        <button className="btn ghost act" type="button" onClick={signOut} disabled={busy}>
          Sign out
        </button>
      </div>
    </section>
  );
}

function DeleteAccount({ supabase }: { supabase: SupabaseClient }) {
  const [understood, setUnderstood] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setFailed(false);
    if (await deleteAccount(supabase)) return leavePage("/login/?deleted=1");
    setDeleting(false);
    setFailed(true);
  }

  return (
    <section className="card danger" aria-labelledby="delete-title">
      <div className="ch">
        <h2 className="ct" id="delete-title">
          Delete account
        </h2>
        <span className="cs">cannot be undone</span>
      </div>
      <p className="small muted lead">This deletes your email, your followed players and your settings for good.</p>
      <div className="confirm">
        <label className="check" htmlFor="delete-confirm">
          <input id="delete-confirm" type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} /> I understand this
          cannot be undone
        </label>
        <button className="btn danger-btn" id="delete-account" type="button" disabled={!understood || deleting} onClick={remove}>
          {deleting ? "Deleting…" : "Delete account"}
        </button>
      </div>
      {failed && (
        <p className="alert" role="alert">
          Could not delete the account. Try again.
        </p>
      )}
    </section>
  );
}

/**
 * Everything under the /account/ page head. The built page shows the sign-in card; once scripts
 * run, a visitor without a session is sent to sign in, and a signed-in visitor sees his cards once
 * his accounts row and followed list are read. `players` is every player he could follow.
 */
export default function AccountView({ players }: { players: FollowPlayer[] }) {
  const [visitor, setVisitor] = useState<Visitor | null>(null);
  const [rows, setRows] = useState<FollowPlayer[] | null>(null);
  const follows = useFollowed(ACCOUNT_SYNC);

  useEffect(() => {
    let live = true;
    (async () => {
      const current = await currentSession();
      if (!live) return;
      if (current === null) return leavePage(SIGN_IN);
      const { supabase, session } = current;
      const [row, steps] = await Promise.all([readAccountRow(supabase, session.user.id), signInSteps(supabase)]);
      const method = signInMethod(steps, session.user.app_metadata?.provider);
      if (live) setVisitor({ supabase, email: session.user.email ?? "–", method, row });
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // The rows are fixed when the list is first read, so an un-followed player stays until a reload.
  useEffect(() => {
    if (follows.synced && rows === null) setRows(followedRows(players, follows.codes));
  }, [follows.synced, follows.codes, players, rows]);

  if (visitor === null || rows === null) return <SignInCard />;

  return (
    <>
      <div className="grid">
        <div className="stack s6">
          <SignInDetails visitor={visitor} />
          <FollowedPlayers rows={rows} codes={follows.codes} toggle={follows.toggle} />
        </div>
        <div className="stack s6">
          <Theme />
          <ThisDevice supabase={visitor.supabase} />
          <div className="sep">Danger area</div>
          <DeleteAccount supabase={visitor.supabase} />
        </div>
      </div>
      <FollowSaveError message={follows.saveFailed} />
    </>
  );
}
