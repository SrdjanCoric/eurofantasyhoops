"use client";

import Countdown from "@/components/Countdown";
import PlayerPhoto from "@/components/PlayerPhoto";
import ScrollingRow, { dupProps } from "@/components/ScrollingRow";
import { oneDecimal, roundLabel } from "@/lib/fixtures";

export type LeaderChip = { slug: string; name: string; avgPir: number; photo: string | null };

export type StatusBarProps = {
  latestRound: number | null;
  nextRound: number | null;
  /** The next round's earliest known tip-off, UTC; the countdown counts to it. */
  firstTipoff: string | null;
  avgPir: number | null;
  /** Best first; Best PIR is the first one's average. */
  leaders: LeaderChip[];
  /** Games a player needs to be a leader (status.json min_games), stated on the tile and the row. */
  minGames: number;
};

/** The row under the header: round, countdown to the next round, Avg / Best PIR and the PIR leaders. */
export default function StatusBar({ latestRound, nextRound, firstTipoff, avgPir, leaders, minGames }: StatusBarProps) {
  const counting = nextRound !== null && firstTipoff !== null;
  const minimum = `min ${minGames} ${minGames === 1 ? "game" : "games"}`;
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
        <div className="col">
          <span className="k">Avg PIR</span>
          <span className="k">Best PIR</span>
        </div>
        <div className="col">
          <span className="v">{oneDecimal(avgPir)}</span>
          <span className="v">{oneDecimal(leaders[0]?.avgPir)}</span>
        </div>
        <span className="min">Best PIR: {minimum}</span>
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
