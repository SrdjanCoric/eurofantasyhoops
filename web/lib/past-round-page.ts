// A finished round's own page at /round/<n>/: its results from games.json, its top fantasy scorers and
// fantasy points per credit from round-pages.json and its awards from round-awards.json. The Python
// package decides every number and order; this module only looks names up and words them.
import { numberText } from "@/lib/minus";
import { smallPhoto } from "@/lib/player-image";
import { AWARDS } from "@/lib/round-awards";
import { roundNav, type RoundNav } from "@/lib/round-pages";
import type { SiteData } from "@/lib/site-data";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

export const NOT_PLAYED = t("pastRound.notPlayed");
export const NO_WINNER = t("pastRound.noWinner");
export const noPrices = (round: number) => t("pastRound.noPrices", { round });

export type ResultClub = { code: string; name: string; abbr: string; crest: string | null };
export type ResultGame = { id: string; home: ResultClub; away: ResultClub; score: [number, number] | null };
/** rank: the place round-pages.json gives; players exactly level share it. */
export type RoundPlayer = { name: string; href: string; photo: string | null; club: string; rank: number };
export type TopScorer = RoundPlayer & { fantasyPoints: string; pir: string };
export type ValueRow = RoundPlayer & { credits: string; ratio: string };
export type RoundAward = { name: string; meaning: string; winners: { name: string; href: string }[]; value: string | null };

export type PastRoundPageProps = {
  round: number;
  nav: RoundNav;
  /** In games.json order: tip-off, then game code. */
  games: ResultGame[];
  topScorers: TopScorer[];
  /** The six in the site's fixed order. */
  awards: RoundAward[];
  /** Null when no player with 15 or more minutes has a price for the round. */
  value: ValueRow[] | null;
  summaries: { results: string; top: string; awards: string; value: string };
};

/** The page of finished round `round`; `image` turns a photo or crest file into an address or null. */
export function pastRoundPageProps(data: SiteData, round: number, image: (file: string | null) => string | null): PastRoundPageProps {
  const entry = data.roundPages.rounds.find((r) => r.round === round);
  const awarded = data.roundAwards.rounds.find((r) => r.round === round);
  if (!entry || !awarded) throw new Error(`Round ${round} is not a finished round in round-pages.json and round-awards.json`);
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const players = new Map(data.players.map((p) => [p.code, p]));
  const club = (code: string): ResultClub => {
    const c = clubs.get(code);
    if (!c) throw new Error(`Round ${round} names club ${code}, which clubs.json does not hold`);
    return { code, name: c.short_name, abbr: c.fantasy_code, crest: image(c.crest_file) };
  };
  const player = (code: string, clubCode: string): Omit<RoundPlayer, "rank"> => {
    const p = players.get(code);
    if (!p) throw new Error(`Round ${round} names player ${code}, which players.json does not hold`);
    return { name: p.name, href: localPath(`/player/${p.slug}/`), photo: smallPhoto(p, image), club: club(clubCode).name };
  };

  const games = data.games
    .filter((g) => g.round === round)
    .map((g) => ({
      id: g.id,
      home: club(g.home),
      away: club(g.away),
      score: g.played && g.home_score !== null && g.away_score !== null ? ([g.home_score, g.away_score] as [number, number]) : null,
    }));
  const topScorers = entry.top_scorers.map((r) => ({
    ...player(r.player_code, r.club),
    rank: r.rank,
    fantasyPoints: numberText(r.fantasy_points, 1),
    pir: numberText(r.pir, 0),
  }));
  const awards = AWARDS.map(({ key, name, meaning }) => {
    const award = awarded.awards.find((a) => a.key === key);
    const winners = (award?.winners ?? []).map((code) => {
      const p = players.get(code);
      if (!p) throw new Error(`Round ${round} awards player ${code}, which players.json does not hold`);
      return { name: p.name, href: localPath(`/player/${p.slug}/`) };
    });
    const value = award?.value ?? null;
    const shown = winners.length === 0 || value === null ? null : numberText(value, key === "best_value" ? 2 : 0);
    return { name, meaning, winners, value: shown };
  });
  const value =
    entry.best_value &&
    entry.best_value.map((r) => ({
      ...player(r.player_code, r.club),
      rank: r.rank,
      credits: numberText(r.credits, 1),
      ratio: numberText(r.ratio, 2),
    }));

  const first = topScorers[0];
  const mvp = awards[0];
  return {
    round,
    nav: roundNav(data, round),
    games,
    topScorers,
    awards,
    value,
    summaries: {
      results: t("pastRound.played", { played: games.filter((g) => g.score !== null).length, count: games.length }),
      top: first ? t("roundPreview.pickSummary", { name: first.name, value: first.fantasyPoints }) : t("pastRound.noPlayer"),
      awards: t("pastRound.mvp", { winners: mvp.winners.length > 0 ? mvp.winners.map((w) => w.name).join(", ") : NO_WINNER }),
      value: value ? t("roundPreview.pickSummary", { name: value[0].name, value: value[0].ratio }) : noPrices(round),
    },
  };
}
