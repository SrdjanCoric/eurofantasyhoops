// The site's ranking rule for lists the page cuts itself, the same as the export's
// (src/elfantasy/ranking.py): values compare exactly (float noise aside), and at a top-N cut every
// entry level with the last one shown is shown too.

/** A value as ranks compare it: rounded to nine decimals, so 0.1 + 0.2 and 0.3 are level. */
export const exact = (value: number): number => Math.round(value * 1e9) / 1e9;

/**
 * The first `top` entries of `sorted` (already in the list's order) and every later entry whose
 * `value` is exactly level with the last of them.
 */
export function topWithTies<T>(sorted: T[], top: number, value: (item: T) => number): T[] {
  if (sorted.length <= top) return sorted.slice();
  const last = exact(value(sorted[top - 1]));
  let end = top;
  while (end < sorted.length && exact(value(sorted[end])) === last) end += 1;
  return sorted.slice(0, end);
}
