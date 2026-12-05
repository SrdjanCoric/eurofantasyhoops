"use client";

import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import { GRADE_LEGEND, NOT_RANKED_TAG, type StatsCardProps } from "@/lib/player-percentiles";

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
      title="Player statistics"
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">season averages</span>}
      className="card pl-stats"
    >
      <div className="hero perf">
        <h3 className="ct">Per game</h3>
        <div className="facts">
          {perGame.map((t) => (
            <div key={t.label} className="fact">
              <b>{t.value}</b>
              <span>{t.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="seg" role="group" aria-label="Statistic group">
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
