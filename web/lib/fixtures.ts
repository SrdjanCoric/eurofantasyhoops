// Formatting for the status bar and the fixtures strip. Every number they show is computed by
// `elfantasy site-data`; this module only writes it out.

import { numberText, whole } from "./minus.ts";

/** Central European time, the zone the built page shows before any script runs (CET or CEST by date). */
export const CET_ZONE = "Europe/Berlin";

const two = (n: number) => String(n).padStart(2, "0");

/**
 * Time left, split into a big part and a small last part. Under a day: "HH:MM" and ":SS". A day or
 * more: "4d 21h" and " 55m", so a long wait never reads as a pile of hours. Nothing below zero.
 */
export function countdownParts(ms: number): { hm: string; s: string } {
  const left = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(left / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  if (hours >= 24) return { hm: `${Math.floor(hours / 24)}d ${hours % 24}h`, s: ` ${minutes}m` };
  return { hm: `${two(hours)}:${two(minutes)}`, s: `:${two(left % 60)}` };
}

/** "Thu 18:30": short weekday and 24-hour time in `timeZone`, or the runtime's own zone when not given. */
export function formatTipoff(iso: string, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("hour")}:${part("minute")}`;
}

function parts(iso: string, timeZone: string | undefined, options: Intl.DateTimeFormatOptions) {
  const list = new Intl.DateTimeFormat("en-GB", { ...options, timeZone }).formatToParts(new Date(iso));
  return (type: Intl.DateTimeFormatPartTypes) => list.find((p) => p.type === type)?.value ?? "";
}

/** "Thu 4 Dec": short weekday, day and month in `timeZone`, or the runtime's own zone when not given. */
export function formatDay(iso: string, timeZone?: string): string {
  const part = parts(iso, timeZone, { weekday: "short", day: "numeric", month: "short" });
  return `${part("weekday")} ${part("day")} ${part("month")}`;
}

/** "Thu": the short weekday in `timeZone`, or the runtime's own zone when not given. */
export function formatWeekday(iso: string, timeZone?: string): string {
  return parts(iso, timeZone, { weekday: "short" })("weekday");
}

/** "20:30": 24-hour time in `timeZone`, or the runtime's own zone when not given. */
export function formatClock(iso: string, timeZone?: string): string {
  const part = parts(iso, timeZone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${part("hour")}:${part("minute")}`;
}

/** "4 Dec": day and short month in `timeZone`, or the runtime's own zone when not given. */
export function formatDate(iso: string, timeZone?: string): string {
  const part = parts(iso, timeZone, { day: "numeric", month: "short" });
  return `${part("day")} ${part("month")}`;
}

/** "CET" or "CEST": the name of Central European time at that moment. */
export function centralEuropeanName(iso: string): string {
  return parts(iso, CET_ZONE, { timeZoneName: "short" })("timeZoneName");
}

/** "R15", or "–" when there is no such round. */
export const roundLabel = (round: number | null) => (round === null ? "–" : `R${round}`);

/** One decimal with a true minus sign ("−2.7", "0.0" when it rounds to nothing), or "–" when there is no value. */
export const oneDecimal = (value: number | null | undefined) => (value == null ? "–" : numberText(value, 1));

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
