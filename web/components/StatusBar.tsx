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
  const minimum = t("games.min", { count: minGames });
  const avgHint = t("status.avgHint");
  const bestHint = t("status.bestHint", { minimum });
  const best = leaders[0];
  return (
    <section className="statusbar" aria-label={t("status.label")}>
      <div className="cell">
        <span className="k">{t("status.round")}</span>
        <span className="v">{roundLabel(latestRound)}</span>
      </div>
      <div className="cell cd">
        <span className="k">{counting ? t("status.untilRound", { round: nextRound }) : t("status.untilNext")}</span>
        {counting ? <Countdown target={firstTipoff} /> : <span className="v">{MISSING}</span>}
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
