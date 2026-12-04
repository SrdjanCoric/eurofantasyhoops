/** "E2026" → "26/27": the start year's last two digits, a slash, the next year's last two. */
export function seasonChip(season: string): string {
  const start = Number(season.slice(1));
  const two = (year: number) => String(year % 100).padStart(2, "0");
  return `${two(start)}/${two(start + 1)}`;
}
