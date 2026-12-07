"use client";

import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import { GRADE_LEGEND, NOT_RANKED_TAG, type StatsCardProps } from "@/lib/player-percentiles";
import { t } from "@/lib/text";

/**
 * The player page's "Player statistics" card: the per-game band, then one button group's rows of
 * percentile bars at a time. A collapsible section on a phone, closed at first.
 */
export default function PlayerStatistics({ perGame, groups, vs, summary }: StatsCardProps) {
  const [shown, setShown] = useState(groups[0].id);
  return (
    <CollapsibleSection
      id="pl-stats"
      starts="closed"
      summary={summary}
      title={t("stats.title")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("stats.head")}</span>}
      className="card pl-stats"
    >
      <div className="hero perf">
        <h3 className="ct">{t("stats.perGame")}</h3>
        <div className="facts">
          {perGame.map((stat) => (
            <div key={stat.label} className="fact">
              <b>{stat.value}</b>
              <span>{stat.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="seg" role="group" aria-label={t("stats.group")}>
        {groups.map((g) => (
          <button key={g.id} type="button" aria-pressed={g.id === shown} onClick={() => setShown(g.id)}>
            {g.label}
          </button>
        ))}
      </div>
      <div className="rowbar">
        <span className="lab">{vs}</span>
        <span className="legend">
          {GRADE_LEGEND.map((l) => (
            <span key={l.text}>
              <i style={{ background: l.color }} />
              {l.text}
            </span>
          ))}
        </span>
      </div>
      {groups.map((g) => (
        <div key={g.id} hidden={g.id !== shown}>
          {g.rows.map((r) => (
            <div key={r.label} className={r.grade === null ? "prow" : `prow ${r.grade.bar}`}>
              {r.label}
              <span className="track">{r.width === null ? null : <i style={{ width: `${r.width}%` }} />}</span>
              <b>{r.value}</b>
              <span className={r.grade === null ? "tag" : `tag ${r.grade.tag}`}>{r.grade === null ? NOT_RANKED_TAG : r.grade.text}</span>
            </div>
          ))}
        </div>
      ))}
    </CollapsibleSection>
  );
}
