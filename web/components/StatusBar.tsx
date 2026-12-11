"use client";

import Countdown from "@/components/Countdown";
import Hint from "@/components/Hint";
import PlayerPhoto from "@/components/PlayerPhoto";
import ScrollingRow, { dupProps } from "@/components/ScrollingRow";
import { oneDecimal, roundLabel } from "@/lib/fixtures";
import { MISSING } from "@/lib/format-language";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

export type LeaderChip = { slug: string; name: string; surname: string; avgPir: number; photo: string | null };

export type StatusBarProps = {
  latestRound: number | null;
  nextRound: number | null;
  /** The next round's earliest known tip-off, UTC; between rounds the countdown counts to it. */
  firstTipoff: string | null;
  /** The round in progress with its games played and in all, or null between rounds. */
  inProgress: { round: number; played: number; total: number } | null;
  /** While a round is in progress, the next tip-off of a game still to play, UTC; the countdown counts to it. */
  nextTipoff: string | null;
  avgPir: number | null;
  /** Best first; the best season average tile shows the first one. */
  leaders: LeaderChip[];
  /** Games a player needs to be a leader (status.json min_games), stated on the tile and the row. */
  minGames: number;
};

/** The row under the header: round, countdown to the next round (to the next game while a round is in progress), season average / best season average PIR and the PIR leaders. */
export default function StatusBar({ latestRound, nextRound, firstTipoff, inProgress, nextTipoff, avgPir, leaders, minGames }: StatusBarProps) {
  const target = inProgress !== null ? nextTipoff : nextRound !== null ? firstTipoff : null;
  const until =
    inProgress !== null ? t("status.untilGame") : nextRound !== null && target !== null ? t("status.untilRound", { round: nextRound }) : t("status.untilNext");
  const minimum = t("games.min", { count: minGames });
  const avgHint = t("status.avgHint");
  const bestHint = t("status.bestHint", { minimum });
  const best = leaders[0];
  return (
    <section className="statusbar" aria-label={t("status.label")}>
      <div className="cell">
        <span className="k">{inProgress === null ? t("status.round") : t("status.roundPlayed", { played: inProgress.played, total: inProgress.total })}</span>
        <span className="v">{roundLabel(inProgress === null ? latestRound : inProgress.round)}</span>
      </div>
      <div className="cell cd">
        <span className="k">{until}</span>
        {target !== null ? <Countdown target={target} /> : <span className="v">{MISSING}</span>}
      </div>
      <div className="cell two">
        <div className="pair">
          <span className="k">
            <Hint text={avgHint}>{t("status.avgPir")}</Hint>
          </span>
          <span className="v">{oneDecimal(avgPir)}</span>
        </div>
        <div className="pair">
          <span className="k">
            <Hint text={bestHint}>{t("status.bestAvg")}</Hint>
          </span>
          <span className="v">{best ? `${oneDecimal(best.avgPir)} · ${best.surname}` : oneDecimal(null)}</span>
        </div>
        <span className="min">{t("status.bestMin", { minimum })}</span>
      </div>
      <div className="ticker">
        <span className="lab">
          {`${t("status.leaders")} `}
          <small className="min">{minimum}</small>
        </span>
        <div className="run">
          {leaders.length > 0 && (
            <ScrollingRow
              renderItems={(dup) =>
                leaders.map((l) => (
                  <a key={`${dup}-${l.slug}`} href={localPath(`/player/${l.slug}/`)} {...dupProps(dup, "tchip")}>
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
