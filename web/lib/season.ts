import { SITE_LANG, type Lang } from "./language.ts";

/**
 * "E2026" → "26/27": the start year's last two digits, a slash, the next year's last two. Every
 * other language writes the start year in full ("2026/27"), as its season labels do.
 */
export function seasonChip(season: string, lang: Lang = SITE_LANG): string {
  const start = Number(season.slice(1));
  const two = (year: number) => String(year % 100).padStart(2, "0");
  return `${lang === "en" ? two(start) : start}/${two(start + 1)}`;
}
