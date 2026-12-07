"use client";

import { useState, type ReactNode } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import { LockTag, MemberLock, memberSummary, type Backdrop, type LockProps } from "@/components/LockedBlock";
import { SIGNED_OUT_VIEW, type MemberView } from "@/lib/member-state";
import {
  NO_SHOTS_SEASON,
  SHOT_FILTERS,
  SHOT_LEGEND_NOTE,
  SITUATION_NOTE,
  passes,
  shotSummary,
  type ShotFilter,
  type ShotMapProps,
} from "@/lib/shot-map";
import { t } from "@/lib/text";

/** The mock-up's half court: 100 units for the 15 m width, baseline at the top, basket at (50, 10.5). */
function Court({ children }: { children: ReactNode }) {
  return (
    <svg className="court" viewBox="-2 -2.5 104 81" role="img" aria-label={t("shots.courtLabel")}>
      <rect className="floor" x="-2" y="-2.5" width="104" height="81" />
      {[9.1, 31.3, 53.5, 75.7].map((x) => (
        <rect key={x} className="plank" x={x} y="-2.5" width="11.1" height="81" />
      ))}
      <rect className="plank" x="97.9" y="-2.5" width="4.1" height="81" />
      <rect className="paint" x="33.7" y="0" width="32.6" height="38.7" />
      <path className="ln" d="M0 78.5V0H100V78.5" />
      <rect className="ln" x="33.7" y="0" width="32.6" height="38.7" />
      <circle className="ln" cx="50" cy="38.7" r="12" />
      <path className="ln" d="M6 0V19.9A45 45 0 0 0 94 19.9V0" />
      <path className="ln" d="M41.7 10.5A8.3 8.3 0 0 0 58.3 10.5" />
      <path className="ln" d="M44 8H56" />
      <circle className="ln" cx="50" cy="10.5" r="1.5" />
      <g>{children}</g>
    </svg>
  );
}

const BACKDROP: Backdrop = { headings: [t("shots.col.situation"), t("shots.col.baskets"), t("shots.col.points")] };

/** The card's numbers: the filters, the court with every shot, and points by situation. */
function ShotMapBody({ empty, marks, unplaced, situations, unplacedLine }: ShotMapProps) {
  const [filter, setFilter] = useState<ShotFilter>("all");
  const shown = marks.filter((m) => passes(m, filter));
  const counted = [...shown, ...unplaced.filter((m) => passes(m, filter))];
  return empty ? (
    <p className="empty-line">{NO_SHOTS_SEASON}</p>
  ) : (
    <>
      <div className="seg" role="group" aria-label={t("shots.filter")}>
        {SHOT_FILTERS.map((f) => (
          <button key={f.id} type="button" aria-pressed={f.id === filter} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      <p className="h2 shot-sum">{shotSummary(counted)}</p>
      <Court>
        {shown.map((m, i) => (
          <circle key={i} className={m.made ? "made" : "miss"} cx={m.cx} cy={m.cy} r={m.r} />
        ))}
      </Court>
      <div className="legend">
        <span>
          <i className="dot" />
          {t("shots.made")}
        </span>
        <span>
          <i className="ring" />
          {t("shots.missed")}
        </span>
        <span>
          <i className="ring big" />
          {t("shots.bigger")}
        </span>
        <span className="legend-end">{SHOT_LEGEND_NOTE}</span>
      </div>
      <div className="tw">
        <table className="dt plain" data-nosort="">
          <thead>
            <tr>
              <th>{t("shots.col.situation")}</th>
              <th>{t("shots.col.baskets")}</th>
              <th>{t("shots.col.points")}</th>
            </tr>
          </thead>
          <tbody>
            {situations.map((r) => (
              <tr key={r.label}>
                <td>{r.label}</td>
                <td>{r.baskets}</td>
                <td>{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">{SITUATION_NOTE}</p>
      {unplacedLine && <p className="unplaced">{unplacedLine}</p>}
    </>
  );
}

const NO_SHOTS = <p className="empty-line">{NO_SHOTS_SEASON}</p>;

/**
 * The player page's "Shot map · points by situation" card. A collapsible section on a phone, closed
 * at first. Without `lock` (accounts off) it is open to everyone: `data` is drawn in the built page,
 * and null means the export has no shots file for him. With `lock` it is a locked block: its numbers
 * come only from `data` handed to it in the browser, and without them `view` says what shows.
 */
export default function PlayerShotMap({
  lock,
  season,
  data,
  view = SIGNED_OUT_VIEW,
}: {
  lock?: LockProps;
  season: string;
  data: ShotMapProps | null;
  view?: MemberView;
}) {
  return (
    <CollapsibleSection
      id="pl-shotmap"
      starts="closed"
      summary={data ? data.foldSummary : lock ? memberSummary(lock.access, view) : NO_SHOTS_SEASON}
      title={
        <>
          {t("shots.title")} <span className="r">{t("shots.sub")}</span>
          <LockTag lock={lock} />
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{season}</span>}
      className="card pl-shotmap"
      access={lock?.access.level}
    >
      {data ? <ShotMapBody {...data} /> : lock ? <MemberLock {...lock} backdrop={BACKDROP} view={view} empty={NO_SHOTS} /> : NO_SHOTS}
    </CollapsibleSection>
  );
}
