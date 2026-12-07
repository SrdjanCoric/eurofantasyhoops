"use client";

import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import LineChart from "@/components/LineChart";
import { NO_GAMES } from "@/lib/player-season";
import type { TrendCardProps } from "@/lib/player-records";
import { t } from "@/lib/text";

/**
 * The player page's "Form trend per round" card: a switcher of nine statistics over one line chart.
 * The built HTML carries the PIR chart; the others are drawn when their button is pressed. Closed at
 * first on a phone.
 */
export default function PlayerTrend({ charts, summary }: TrendCardProps) {
  const [chosen, setChosen] = useState(0);
  const shown = charts?.[chosen];
  return (
    <CollapsibleSection
      id="pl-trend"
      starts="closed"
      summary={summary}
      title={
        <>
          {t("player.trend")} <span className="r">{t("player.perRound")}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={shown ? <span className="cs">{shown.name}</span> : undefined}
      className="card"
    >
      {charts === null || shown === undefined ? (
        <p className="empty-line">{NO_GAMES}</p>
      ) : (
        <>
          <div className="seg statseg" role="group" aria-label={t("player.trendPick")}>
            {charts.map((c, i) => (
              <button key={c.name} type="button" aria-pressed={i === chosen} onClick={() => setChosen(i)}>
                {c.name}
              </button>
            ))}
          </div>
          <div className="chartbox trendbox">
            <LineChart {...shown.chart} />
          </div>
        </>
      )}
    </CollapsibleSection>
  );
}
