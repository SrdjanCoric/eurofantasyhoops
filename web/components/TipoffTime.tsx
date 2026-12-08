"use client";

import { useSyncExternalStore } from "react";
import { CET_ZONE, formatClock, formatDay, formatTipoff } from "@/lib/fixtures";
import { t } from "@/lib/text";

const never = () => () => {};

/**
 * The zone tip-offs are shown in: Central European time in the built page, the visitor's own zone
 * (undefined) once the page has loaded.
 */
export function useTipoffZone(): string | undefined {
  // The server snapshot is used for the built HTML and during hydration, so both agree on CET.
  const loaded = useSyncExternalStore(never, () => true, () => false);
  return loaded ? undefined : CET_ZONE;
}

/** A game's tip-off: Central European time in the built page, the visitor's own zone once loaded. */
export default function TipoffTime({ date }: { date: string | null }) {
  const zone = useTipoffZone();
  if (date === null) return <>{t("tipoff.tbc")}</>;
  return <>{formatTipoff(date, zone)}</>;
}

/** A tip-off with its date, "Thu 10 Dec 20:30": Central European time in the built page, the visitor's own zone once loaded. */
export function TipoffDate({ date }: { date: string | null }) {
  const zone = useTipoffZone();
  if (date === null) return <>{t("tipoff.tbc")}</>;
  return <>{t("changes.when", { day: formatDay(date, zone), time: formatClock(date, zone) })}</>;
}
