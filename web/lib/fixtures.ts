// Formatting for the status bar and the fixtures strip. Every number they show is computed by
// `elfantasy site-data`; this module only writes it out.

import { SITE_LANG } from "./language.ts";
import { MISSING, clockText, dateText, dayText, decimalText, tipoffText, weekdayText } from "./format-language.ts";
import { whole } from "./minus.ts";
import { t } from "./text.ts";

/** Central European time, the zone the built page shows before any script runs (CET or CEST by date). */
export const CET_ZONE = "Europe/Berlin";

const two = (n: number) => String(n).padStart(2, "0");

/**
 * Time left, split into a big part and a small last part, the seconds always ticking. Under a day:
 * "HH:MM" and ":SS". A day or more: "4d 21:55" and ":38", so a long wait never reads as a pile of
 * hours. Nothing below zero.
 */
export function countdownParts(ms: number): { hm: string; s: string } {
  const left = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(left / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  const s = `:${two(left % 60)}`;
  if (hours >= 24) return { hm: t("countdown.long", { days: Math.floor(hours / 24), time: `${two(hours % 24)}:${two(minutes)}` }), s };
  return { hm: `${two(hours)}:${two(minutes)}`, s };
}

/** "Thu 18:30": short weekday and 24-hour time in `timeZone`, or the runtime's own zone when not given. */
export const formatTipoff = (iso: string, timeZone?: string) => tipoffText(iso, SITE_LANG, timeZone);

/** "Thu 4 Dec": short weekday, day and month in `timeZone`, or the runtime's own zone when not given. */
export const formatDay = (iso: string, timeZone?: string) => dayText(iso, SITE_LANG, timeZone);

/** "Thu": the short weekday in `timeZone`, or the runtime's own zone when not given. */
export const formatWeekday = (iso: string, timeZone?: string) => weekdayText(iso, SITE_LANG, timeZone);

/** "20:30": 24-hour time in `timeZone`, or the runtime's own zone when not given. */
export const formatClock = (iso: string, timeZone?: string) => clockText(iso, SITE_LANG, timeZone);

/** "4 Dec": day and short month in `timeZone`, or the runtime's own zone when not given. */
export const formatDate = (iso: string, timeZone?: string) => dateText(iso, SITE_LANG, timeZone);

function parts(iso: string, timeZone: string | undefined, options: Intl.DateTimeFormatOptions) {
  const list = new Intl.DateTimeFormat("en-GB", { ...options, timeZone }).formatToParts(new Date(iso));
  return (type: Intl.DateTimeFormatPartTypes) => list.find((p) => p.type === type)?.value ?? "";
}

/** "CET" or "CEST": the name of Central European time at that moment. */
export function centralEuropeanName(iso: string): string {
  return parts(iso, CET_ZONE, { timeZoneName: "short" })("timeZoneName");
}

/** "R15", or the missing-value dash when there is no such round. */
export const roundLabel = (round: number | null) => (round === null ? MISSING : t("round.short", { round }));

/** One decimal with a true minus sign ("−2.7", "0.0" when it rounds to nothing), or the missing-value dash when there is no value. */
export const oneDecimal = (value: number | null | undefined) => decimalText(value, 1);

export { whole };

type Side = { abbr: string; crest: string | null };

export type StripGame = {
  /** games.json `id`, the last part of /match/<id>/. */
  id: string;
  home: Side;
  away: Side;
  date: string | null;
  /** Home then away, when the game has been played. */
  score: [number, number] | null;
};
