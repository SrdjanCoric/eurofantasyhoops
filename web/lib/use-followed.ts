"use client";

import { useEffect, useRef, useState } from "react";
import { readFollowed, toggleFollowed, writeFollowed } from "./follow";
import { t } from "./text";

/**
 * How the browser's followed list is kept in step with an account: once per page load, and on every
 * star press (true when saved, "full" at the account's cap, false when refused). Accounts are switched
 * off, so the site uses BROWSER_ONLY; the account page hands in lib/follow-sync.ts's ACCOUNT_SYNC.
 */
export type FollowSyncer = {
  syncFollowed: () => Promise<void>;
  saveFollow: (code: string, following: boolean) => Promise<boolean | "full">;
};

/** The list lives in the browser alone: nothing is read or sent anywhere. */
export const BROWSER_ONLY: FollowSyncer = {
  syncFollowed: async () => {},
  saveFollow: async () => true,
};

/** How long "Could not save. Try again." stays after a star press the account refused. */
export const SAVE_ERROR_MS = 4000;

export const SAVE_ERROR = t("follow.saveError");

export const LIMIT_ERROR = t("follow.limitError");

/**
 * The followed codes for a component with stars. The browser's list shows at once; once the page
 * load's sync with `syncer` is done (`synced`), its result shows. `toggle` changes a star at once,
 * writes the browser's list and hands the press to `syncer`; a refused write puts the star back and
 * sets `saveFailed` (the message to show) for a few seconds. With BROWSER_ONLY nothing is refused.
 */
export function useFollowed(syncer: FollowSyncer = BROWSER_ONLY) {
  const [codes, setCodes] = useState<string[]>([]);
  const [synced, setSynced] = useState(false);
  const [saveFailed, setSaveFailed] = useState<string | null>(null);
  const current = useRef<string[]>([]);
  const settled = useRef(false);
  // Presses made before the sync's read is answered; that read is older than they are.
  const early = useRef(new Map<string, boolean>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = (next: string[]) => {
    current.current = next;
    setCodes(next);
  };

  useEffect(() => {
    let live = true;
    show(readFollowed());
    syncer.syncFollowed().then(() => {
      if (!live) return;
      let next = readFollowed();
      for (const [code, following] of early.current) {
        next = next.filter((c) => c !== code);
        if (following) next.push(code);
      }
      if (early.current.size > 0) writeFollowed(next);
      settled.current = true;
      early.current.clear();
      show(next);
      setSynced(true);
    });
    return () => {
      live = false;
      clearTimeout(timer.current);
    };
  }, []);

  const toggle = async (code: string) => {
    const following = !current.current.includes(code);
    const next = toggleFollowed(current.current, code);
    show(next);
    writeFollowed(next);
    if (!settled.current) early.current.set(code, following);
    const saved = await syncer.saveFollow(code, following);
    if (saved === true) return;
    early.current.delete(code);
    // Put this star back, keeping any other press made while the write was out.
    if (current.current.includes(code) === following) {
      const back = toggleFollowed(current.current, code);
      show(back);
      writeFollowed(back);
    }
    setSaveFailed(saved === "full" ? LIMIT_ERROR : SAVE_ERROR);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaveFailed(null), SAVE_ERROR_MS);
  };

  return { codes, synced, toggle, saveFailed };
}
