"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { UserIcon } from "./icons";

/**
 * The header's last button: "Sign in" in the built HTML, "Account" once the browser finds a saved
 * session. It follows signing in and out while the page is open.
 */
export default function AccountButton() {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const client = getSupabase();
    if (client === null) return;
    let stop: (() => void) | null = null;
    let live = true;
    client
      .then((supabase) => {
        if (!live) return;
        const { data } = supabase.auth.onAuthStateChange((_event, session) => setSignedIn(session !== null));
        stop = () => data.subscription.unsubscribe();
      })
      .catch(() => {});
    return () => {
      live = false;
      stop?.();
    };
  }, []);

  if (signedIn) {
    return (
      <a className="btn ghost acct" href="/account/" aria-label="Account">
        <span className="acct-av">
          <UserIcon />
        </span>
        <span className="lbl">Account</span>
      </a>
    );
  }
  return (
    <a className="btn" href="/login/" aria-label="Sign in">
      <UserIcon />
      <span className="lbl">Sign in</span>
    </a>
  );
}
