"use client";

import { useSyncExternalStore } from "react";
import { CET_ZONE, formatTipoff } from "@/lib/fixtures";

const never = () => () => {};

/** A game's tip-off: Central European time in the built page, the visitor's own zone once loaded. */
export default function TipoffTime({ date }: { date: string | null }) {
  // The server snapshot is used for the built HTML and during hydration, so both agree on CET.
  const loaded = useSyncExternalStore(never, () => true, () => false);
  if (date === null) return <>TBC</>;
  return <>{formatTipoff(date, loaded ? undefined : CET_ZONE)}</>;
}
