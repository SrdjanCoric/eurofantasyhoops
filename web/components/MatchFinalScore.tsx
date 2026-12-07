"use client";

import CollapsibleSection from "@/components/CollapsibleSection";
import type { FinalScoreProps, FinalScoreRow } from "@/lib/match-page";
import ClubCrest from "./ClubCrest";
import { t } from "@/lib/text";

function Row({ row }: { row: FinalScoreRow }) {
  return (
    <tr>
      <td>
        <span className="who">
          <ClubCrest abbreviation={row.club.abbr} src={row.club.crest} />
          {row.club.abbr}
        </span>
      </td>
      {row.periods?.map((points, i) => <td key={i}>{points}</td>)}
      <td>
        <b>{row.total}</b>
      </td>
    </tr>
  );
}

/** The after view's "Final score" card: points per period for each club, home first, then the total. */
export default function MatchFinalScore({ columns, home, away, summary }: FinalScoreProps) {
  return (
    <CollapsibleSection id="mt-final" starts="open" summary={summary} title={t("match.finalScore")} titleClassName="ct" headClassName="ch" className="card">
      <div className="tw">
        <table className="dt plain periods" data-nosort="">
          <thead>
            <tr>
              <th>
                <span className="sr-only">{t("injuries.col.club")}</span>
              </th>
              {columns?.map((label) => <th key={label}>{label}</th>)}
              <th>{t("match.total")}</th>
            </tr>
          </thead>
          <tbody>
            <Row row={home} />
            <Row row={away} />
          </tbody>
        </table>
      </div>
    </CollapsibleSection>
  );
}
