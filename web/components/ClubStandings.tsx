"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import NameWords from "@/components/NameWords";
import {
  STANDINGS_COLUMNS,
  nextColumnSort,
  signedWhole,
  sortColumn,
  standingsValue,
  type ClubPageProps,
  type ColumnSort,
  type StandingsKey,
  type StandingsRow,
} from "@/lib/club-page";
import { countText } from "@/lib/standings";
import { t } from "@/lib/text";

/** One of the two ten-row tables; each sorts on its own and opens in standings order, no column marked. */
function StandingsTable({ rows }: { rows: StandingsRow[] }) {
  const [sort, setSort] = useState<ColumnSort<StandingsKey> | null>(null);
  const sorted = sort === null ? rows : sortColumn(rows, sort.direction, (r) => standingsValue(r, sort.key));
  return (
    <div className="s6 tw">
      <table className="dt plain tight stand">
        <thead>
          <tr>
            {STANDINGS_COLUMNS.map((c) => (
              <th key={c.key} aria-sort={sort?.key === c.key ? sort.direction : undefined} onClick={() => setSort(nextColumnSort(sort, c.key, ["name"]))}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.code} className={r.me ? "me" : undefined}>
              <td className={r.zone ? `rk ${r.zone}` : "rk"}>{r.place}</td>
              <td>
                <a className="who" href={r.club.href}>
                  <ClubCrest abbreviation={r.club.abbreviation} src={r.club.crest} />
                  <span className="tn">
                    <NameWords name={r.club.name} />
                  </span>
                </a>
              </td>
              <td>{countText(r.games)}</td>
              <td>{countText(r.wins)}</td>
              <td>{countText(r.losses)}</td>
              <td>
                <b>{r.shareText}</b>
              </td>
              <td>{signedWhole(r.diff)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The Standings tab's card: the league table in two halves, this club highlighted. */
export default function ClubStandings({ club, rows, summary }: ClubPageProps["standings"]) {
  return (
    <CollapsibleSection
      id="cl-standings"
      starts="open"
      summary={summary}
      title={t("club.standings")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("club.highlighted", { club })}</span>}
      className="card cl-standings"
    >
      <div className="legend">
        <span>
          <i className="z1" />
          {t("club.playoffs", { first: 1, last: 6 })}
        </span>
        <span>
          <i className="z2" />
          {t("club.playIn", { first: 7, last: 10 })}
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="empty-line">{t("club.noGamesSentence")}</p>
      ) : (
        <div className="grid">
          <StandingsTable rows={rows.filter((r) => r.place <= 10)} />
          <StandingsTable rows={rows.filter((r) => r.place > 10)} />
        </div>
      )}
    </CollapsibleSection>
  );
}
