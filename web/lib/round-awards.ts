// The player page's "Round awards" card, read from round-awards.json (see round-awards.schema.json).
// The Python package decides every round's winners; this module only finds his and words them.

import type { AwardKey, RoundAwardsData } from "@/lib/site-data";
import { t } from "@/lib/text";

export type { AwardKey, RoundAwardsData };

/** The six awards in their fixed order: the tile meaning, and the longer one of the "Won by" list. */
export const AWARDS: { key: AwardKey; name: string; meaning: string; wonMeaning: string }[] = [
  { key: "mvp", name: t("award.mvpOfRound"), meaning: t("award.mvp.meaning"), wonMeaning: t("award.mvp.won") },
  { key: "on_fire", name: t("award.onFire"), meaning: t("award.onFire.meaning"), wonMeaning: t("award.onFire.meaning") },
  { key: "guardian", name: t("award.guardian"), meaning: t("award.guardian.meaning"), wonMeaning: t("award.guardian.meaning") },
  { key: "conductor", name: t("award.conductor"), meaning: t("award.conductor.meaning"), wonMeaning: t("award.conductor.meaning") },
  { key: "rebounder", name: t("award.rebounder"), meaning: t("award.rebounder.meaning"), wonMeaning: t("award.rebounder.meaning") },
  { key: "best_value", name: t("award.bestValue"), meaning: t("award.bestValue.meaning"), wonMeaning: t("award.bestValue.won") },
];

export const NO_AWARDS = t("awards.none");
const NOTE = t("awards.note");

/** The rounds of a chip: "6, 12, 18" in English, "6., 12. i 18." in Serbian. */
function roundList(rounds: number[]): string {
  const each = rounds.map((round) => t("awards.roundEach", { round }));
  if (each.length === 1) return each[0];
  return t("awards.roundsAnd", { list: each.slice(0, -1).join(", "), last: each[each.length - 1] });
}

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
      chip: t("awards.chip", { count: list.length, rounds: roundList(list) }),
    })),
    tiles: AWARDS.map((a) => ({ name: a.name, meaning: a.meaning, won: rounds.get(a.key)!.length > 0 })),
    note: won.length > 0 ? t("awards.noteWon", { name: surname }) : NOTE,
    summary: won.length > 0 ? won.map((w) => t("awards.times", { award: w.award.name, count: w.rounds.length })).join(" · ") : NO_AWARDS,
  };
}
