"use client";

import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import Hint from "@/components/Hint";
import NameWords from "@/components/NameWords";
import PlayerPhoto from "@/components/PlayerPhoto";
import {
  ROSTER_COLUMNS,
  ROSTER_FIRST_SORT,
  ROSTER_PHONE_ORDER,
  nextRosterSort,
  sortRoster,
  type ClubPageProps,
  type RosterKey,
  type RosterRow,
} from "@/lib/club-page";
import { usePhone } from "@/lib/fold";
import { statusPill } from "@/lib/injury-card";
import { oneDecimal } from "@/lib/fixtures";
import { numberText } from "@/lib/minus";
import { t } from "@/lib/text";

function cell(key: RosterKey, row: RosterRow) {
  switch (key) {
    case "name":
      return (
        <td key={key}>
          <span className="who">
            <PlayerPhoto name={row.name} src={row.photo} />
            <a href={row.href}>
              <NameWords name={row.name} />
            </a>
            {row.small_sample && (
              <>
                {" "}
                <span className="tag-small">{t("club.smallSample")}</span>
              </>
            )}
            {row.status && (
              <>
                {" "}
                <span className={`pill ${statusPill(row.status).style}`} title={row.statusHint ?? undefined}>
                  {statusPill(row.status).label}
                </span>
              </>
            )}
          </span>
        </td>
      );
    case "position":
      return <td key={key}>{row.position}</td>;
    case "games":
      return <td key={key}>{row.games}</td>;
    case "pir":
      return (
        <td key={key}>{row.pir === null ? "–" : <span className="pirchip">{oneDecimal(row.pir)}</span>}</td>
      );
    case "points_per_credit":
      return <td key={key}>{row[key] === null ? "–" : numberText(row[key], 2)}</td>;
    default:
      return <td key={key}>{oneDecimal(row[key])}</td>;
  }
}

/** The Overview's "Roster" card: every active player's per-game averages, sortable, Player pinned on a phone. */
export default function ClubRoster({ club, rows, summary }: ClubPageProps["roster"]) {
  const [sort, setSort] = useState(ROSTER_FIRST_SORT);
  const phone = usePhone();
  const columns = phone ? ROSTER_PHONE_ORDER.map((key) => ROSTER_COLUMNS.find((c) => c.key === key)!) : ROSTER_COLUMNS;
  return (
    <CollapsibleSection
      id="cl-roster"
      starts="closed"
      summary={summary}
      title={
        <>
          {t("club.roster")} <span className="r">{club}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("club.rosterHead")}</span>}
      className="card flush cl-roster"
    >
      <div className="tw">
        <table className="dt plain sticky" id="roster-table">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} aria-sort={sort.key === c.key ? sort.direction : undefined} onClick={() => setSort(nextRosterSort(sort, c.key))}>
                  <Hint text={c.title} sortable>
                    {c.label}
                  </Hint>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortRoster(rows, sort).map((r) => (
              <tr key={r.code}>{columns.map((c) => cell(c.key, r))}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </CollapsibleSection>
  );
}
