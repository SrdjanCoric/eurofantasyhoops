"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import { usePhone } from "@/lib/fold";
import {
  COACH_DASH,
  COACH_DESKTOP,
  COACH_FIRST_SORT,
  COACH_LABELS,
  COACH_PHONE,
  coachNumber,
  nextCoachSort,
  sortCoaches,
  type CoachKey,
  type CoachRow,
  type CoachSort,
} from "@/lib/coaches";
import { t } from "@/lib/text";

function Cell({ row, column }: { row: CoachRow; column: CoachKey }) {
  switch (column) {
    case "coach":
      return <td>{row.name ?? <span className="flat">{COACH_DASH}</span>}</td>;
    case "club":
      return (
        <td className="lcol">
          <a className="who" href={row.href}>
            <ClubCrest abbreviation={row.abbr} src={row.crest} />
            {row.clubName}
          </a>
        </td>
      );
    case "credits":
      return <td>{coachNumber(row.credits, 1)}</td>;
    case "points":
      return <td>{coachNumber(row.points, 1)}</td>;
    case "perCredit":
      return <td>{coachNumber(row.perCredit, 2)}</td>;
  }
}

/**
 * The Coaches section of /prices/ (anchor #coaches): every club's head coach with his credits,
 * the fantasy game's points per game for him and those points per credit, sortable by any column.
 * It reads only public data, so it shows whether or not the price radar has its numbers.
 */
export default function CoachTable({ rows }: { rows: CoachRow[] }) {
  const phone = usePhone();
  const [sort, setSort] = useState<CoachSort>(COACH_FIRST_SORT);
  const columns = phone ? COACH_PHONE : COACH_DESKTOP;
  return (
    <section className="coaches" id="coaches">
      <div className="rowbar">
        <div>
          <div className="eyebrow">{t("coaches.eyebrow")}</div>
          <h2 className="h1">{t("coaches.title")}</h2>
        </div>
        <span className="cs push">{t("coaches.head")}</span>
      </div>
      <div className="card flush">
        <div className="tw">
          <table className="dt" id="coach-table">
            <thead>
              <tr>
                {columns.map((key) => (
                  <th
                    key={key}
                    className={key === "club" ? "lcol" : undefined}
                    aria-sort={sort.key === key ? sort.direction : undefined}
                    onClick={() => setSort(nextCoachSort(sort, key))}
                  >
                    {COACH_LABELS[key]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortCoaches(rows, sort).map((r) => (
                <tr key={r.club}>
                  {columns.map((key) => (
                    <Cell key={key} row={r} column={key} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
