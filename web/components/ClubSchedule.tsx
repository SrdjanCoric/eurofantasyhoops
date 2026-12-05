"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import { SCHEDULE_COLUMNS, SCHEDULE_FIRST_SORT, nextColumnSort, scheduleValue, sortColumn, type ClubPageProps } from "@/lib/club-page";
import { valueText } from "@/lib/defence-vs-position";

/** The Ratings tab's "Schedule strength" card: the fantasy points every club allows per game to guards, forwards and centers, sortable. */
export default function ClubSchedule({ rows, summary }: ClubPageProps["schedule"]) {
  const [sort, setSort] = useState(SCHEDULE_FIRST_SORT);
  const sorted = sortColumn(rows, sort.direction, (r) => scheduleValue(r, sort.key));
  return (
    <CollapsibleSection
      id="cl-schedule"
      starts="closed"
      summary={summary}
      title={
        <>
          Schedule strength <span className="r">points allowed by position</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">vs guards, forwards, centers</span>}
      className="card s6 cl-schedule"
    >
      <p className="small muted cl-lead">
        A higher number means the team gives up points to that position more easily, which is a good matchup for opposing players there.
      </p>
      <div className="tw">
        <table className="dt plain tight" id="dvp-table">
          <thead>
            <tr>
              {SCHEDULE_COLUMNS.map((c) => (
                <th key={c.key} aria-sort={sort.key === c.key ? sort.direction : undefined} onClick={() => setSort(nextColumnSort(sort, c.key, ["name"]))}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.code} className={r.me ? "me" : undefined}>
                <td>
                  <a className="who" href={r.club.href}>
                    <ClubCrest abbreviation={r.club.abbreviation} src={r.club.crest} />
                    {r.club.fullName}
                  </a>
                </td>
                <td>{valueText(r.guards)}</td>
                <td>{valueText(r.forwards)}</td>
                <td>{valueText(r.centers)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </CollapsibleSection>
  );
}
