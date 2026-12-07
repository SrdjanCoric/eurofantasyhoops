import type { LeaderChip } from "@/components/StatusBar";
import type { StripGame } from "@/lib/fixtures";

/** `n` leader chips, best first; only the first has a photo. */
export function leaderChips(n: number): LeaderChip[] {
  return Array.from({ length: n }, (_, i) => ({
    slug: `player-${i + 1}`,
    name: `First${i + 1} Last${i + 1}`,
    surname: `Last${i + 1}`,
    avgPir: 24 - i,
    photo: i === 0 ? "/images/players/000001.png" : null,
  }));
}

/** `n` games of one round, game codes 141 up; played ones carry a score. */
export function stripGames(n: number, played: boolean): StripGame[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `E2026-${141 + i}`,
    home: { abbr: `H${i}A`, crest: i === 0 ? "/images/clubs/MAD.png" : null },
    away: { abbr: `A${i}B`, crest: null },
    date: `2026-12-1${i}T17:30:00Z`,
    score: played ? [70 + i, 80 + i] : null,
  }));
}
