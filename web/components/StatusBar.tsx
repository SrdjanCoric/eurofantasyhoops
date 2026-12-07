"use client";

import Countdown from "@/components/Countdown";
import Hint from "@/components/Hint";
import PlayerPhoto from "@/components/PlayerPhoto";
import ScrollingRow, { dupProps } from "@/components/ScrollingRow";
import { oneDecimal, roundLabel } from "@/lib/fixtures";

export type LeaderChip = { slug: string; name: string; surname: string; avgPir: number; photo: string | null };

export type StatusBarProps = {
  latestRound: number | null;
  nextRound: number | null;
  /** The next round's earliest known tip-off, UTC; the countdown counts to it. */
  firstTipoff: string | null;
  avgPir: number | null;
  /** Best first; the best season average tile shows the first one. */
  leaders: LeaderChip[];
  /** Games a player needs to be a leader (status.json min_games), stated on the tile and the row. */
  minGames: number;
};

/** The row under the header: round, countdown to the next round, season average / best season average PIR and the PIR leaders. */
export default function StatusBar({ latestRound, nextRound, firstTipoff, avgPir, leaders, minGames }: StatusBarProps) {
  const counting = nextRound !== null && firstTipoff !== null;
  const minimum = `min ${minGames} ${minGames === 1 ? "game" : "games"}`;
  const avgHint = "Average PIR of every player game this season.";
  const bestHint = `Highest per-game PIR average this season, ${minimum}.`;
  const best = leaders[0];
  return (
    <section className="statusbar" aria-label="Season status">
      <div className="cell">
        <span className="k">Round</span>
        <span className="v">{roundLabel(latestRound)}</span>
      </div>
      <div className="cell cd">
        <span className="k">{counting ? `Until round ${nextRound}` : "Until next round"}</span>
        {counting ? <Countdown target={firstTipoff} /> : <span className="v">–</span>}
      </div>
      <div className="cell two">
        <div className="pair">
          <span className="k">
            <Hint text={avgHint}>Season avg PIR</Hint>
          </span>
          <span className="v">{oneDecimal(avgPir)}</span>
        </div>
        <div className="pair">
          <span className="k">
            <Hint text={bestHint}>Best season avg</Hint>
          </span>
          <span className="v">{best ? `${oneDecimal(best.avgPir)} · ${best.surname}` : oneDecimal(null)}</span>
        </div>
        <span className="min">Best season avg: {minimum}</span>
      </div>
      <div className="ticker">
        <span className="lab">
          PIR leaders <small className="min">{minimum}</small>
        </span>
        <div className="run">
          {leaders.length > 0 && (
            <ScrollingRow
              renderItems={(dup) =>
                leaders.map((l) => (
                  <a key={`${dup}-${l.slug}`} href={`/player/${l.slug}/`} {...dupProps(dup, "tchip")}>
                    <PlayerPhoto name={l.name} src={l.photo} size="sm" />
                    {l.name} <em>{oneDecimal(l.avgPir)}</em>
                  </a>
                ))
              }
            />
          )}
        </div>
      </div>
    </section>
  );
}
