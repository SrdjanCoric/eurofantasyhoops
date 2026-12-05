// The player page's "Round awards" card, read from round-awards.json (see round-awards.schema.json).
// The Python package decides every round's winners; this module only finds his and words them.

import type { AwardKey, RoundAwardsData } from "@/lib/site-data";

export type { AwardKey, RoundAwardsData };

/** The six awards in their fixed order: the tile meaning, and the longer one of the "Won by" list. */
export const AWARDS: { key: AwardKey; name: string; meaning: string; wonMeaning: string }[] = [
  { key: "mvp", name: "MVP of the round", meaning: "Highest PIR", wonMeaning: "Highest PIR of the round" },
  { key: "on_fire", name: "On fire", meaning: "Most points", wonMeaning: "Most points" },
  { key: "guardian", name: "Guardian", meaning: "Most steals plus blocks", wonMeaning: "Most steals plus blocks" },
  { key: "conductor", name: "Conductor", meaning: "Most assists", wonMeaning: "Most assists" },
  { key: "rebounder", name: "Rebounder", meaning: "Most rebounds", wonMeaning: "Most rebounds" },
  { key: "best_value", name: "Best value", meaning: "Most PIR per credit", wonMeaning: "Most PIR per credit (15+ minutes)" },
];

export const NO_AWARDS = "No round awards yet this season";
const NOTE = "Each award goes to the round's leader in one category. The meanings are our reading of the box scores, not official rules.";

export type WonAward = { name: string; meaning: string; chip: string };
export type AwardTile = { name: string; meaning: string; won: boolean };
export type AwardsCardProps = {
  season: string;
  surname: string;
  /** The awards he has won, most often first, then in the fixed order. */
  won: WonAward[];
  /** All six, in the fixed order. */
  tiles: AwardTile[];
  note: string;
  summary: string;
};

/** The card for the player with league code `code`; `surname` is the one on his trading card. */
export function awardsCardProps(data: RoundAwardsData, code: string, surname: string, season: string): AwardsCardProps {
  const rounds = new Map<AwardKey, number[]>(AWARDS.map((a) => [a.key, []]));
  for (const r of data.rounds) {
    for (const award of r.awards) if (award.winners.includes(code)) rounds.get(award.key)!.push(r.round);
  }
  const won = AWARDS.map((a, order) => ({ award: a, order, rounds: rounds.get(a.key)!.sort((x, y) => x - y) }))
    .filter((w) => w.rounds.length > 0)
    .sort((x, y) => y.rounds.length - x.rounds.length || x.order - y.order);
  return {
    season,
    surname,
    won: won.map(({ award, rounds: list }) => ({
      name: award.name,
      meaning: award.wonMeaning,
      chip: `${list.length}× · ${list.length === 1 ? "round" : "rounds"} ${list.join(", ")}`,
    })),
    tiles: AWARDS.map((a) => ({ name: a.name, meaning: a.meaning, won: rounds.get(a.key)!.length > 0 })),
    note: won.length > 0 ? `${NOTE} Outlined tiles are the ones ${surname} has won.` : NOTE,
    summary: won.length > 0 ? won.map((w) => `${w.award.name} ${w.rounds.length}×`).join(" · ") : NO_AWARDS,
  };
}
