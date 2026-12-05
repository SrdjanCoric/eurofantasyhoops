import { afterAll, beforeAll } from "vitest";
import type { DomesticGame, DomesticLine, DomesticPlayer, SiteData } from "@/lib/site-data";

/**
 * The visitor's own time zone for a test file: far from Central Europe, so the built page (CET) and
 * the loaded page (the visitor's zone) cannot agree.
 */
export function inTokyo() {
  const before = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "Asia/Tokyo";
  });
  afterAll(() => {
    process.env.TZ = before;
  });
}

/** Real Madrid's gap before R16: 22:45 CET on 3 Dec (06:45 on 4 Dec in Tokyo) to 20:45 CET on 10 Dec (04:45 on 11 Dec in Tokyo). */
export const GAP = { next_round: 16, from: "2026-12-03T21:45:00Z", to: "2026-12-10T19:45:00Z" };

/** The league code of the sample player named `name`. */
export const code = (data: SiteData, name: string) => {
  const found = data.players.find((p) => p.name === name);
  if (!found) throw new Error(`no ${name} in the sample`);
  return found.code;
};

/** A line of `[minutes, pir]`, with points, rebounds and assists that tell the columns apart. */
export const line = (player_code: string, minutes: number, pir: number, points = 11, rebounds = 7, assists = 3): DomesticLine => ({
  player_code,
  minutes,
  points,
  rebounds,
  assists,
  pir,
});

/** A domestic game against "Rival <round>"; a home win 90–80 unless said. */
export function game(round: number, date: string, lines: DomesticLine[], extra: Partial<DomesticGame> = {}): DomesticGame {
  return { round, date, opponent: `Rival ${round}`, home: true, club_score: 90, opponent_score: 80, in_gap: false, lines, unsure: [], ...extra };
}

/** Domestic averages; only PIR, minutes and points are told apart. */
export const averages = (games: number, pir: number, minutes: number, points = 8.5, euroleague_minutes: number | null = 20.5): DomesticPlayer => ({
  games,
  minutes,
  points,
  rebounds: 3.8,
  assists: 1.8,
  pir,
  euroleague_minutes,
});
