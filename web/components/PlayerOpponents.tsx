"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import { usePhone } from "@/lib/fold";
import {
  OPPONENT_COLUMNS,
  OPPONENT_PHONE_ORDER,
  nextSort,
  oneDecimal,
  ordered,
  sortOpponents,
  whole,
  type OpponentKey,
  type OpponentRow,
  type OpponentsCardProps,
  type Sort,
} from "@/lib/player-career";
import { AS_WRITTEN, t } from "@/lib/text";

function cell(key: OpponentKey, row: OpponentRow) {
  switch (key) {
    case "opponent":
      return (
        <td key={key}>
          <span className="who">
            <ClubCrest abbreviation={row.club.abbreviation} src={row.club.crest} />
            {row.next ? (
              <span>
                <span {...{ [AS_WRITTEN]: "" }}>{row.club.name}</span>
                <span className="nexttag">{t("career.nextOpponent")}</span>
              </span>
            ) : (
              <span {...{ [AS_WRITTEN]: "" }}>{row.club.name}</span>
            )}
          </span>
        </td>
      );
    case "games":
      return <td key={key}>{row.games}</td>;
    case "points":
      return (
        <td key={key}>
          <b>{oneDecimal(row.points)}</b>
        </td>
      );
    case "maxPir":
      return <td key={key}>{whole(row.maxPir)}</td>;
    case "pir":
      return (
        <td key={key} className="acc">
          {oneDecimal(row.pir)}
        </td>
      );
    default:
      return <td key={key}>{oneDecimal(row[key])}</td>;
  }
}

/** The player page's "Against each opponent" card: one row per club he has played, the next opponent first and highlighted, sortable. Closed at first on a phone. */
export default function PlayerOpponents({ line, rows, empty, summary }: OpponentsCardProps) {
  const [sort, setSort] = useState<Sort<OpponentKey>>(null);
  const columns = ordered(OPPONENT_COLUMNS, OPPONENT_PHONE_ORDER, usePhone());
  return (
    <CollapsibleSection
      id="pl-opponents"
      starts="closed"
      summary={summary}
      title={t("career.opponentsTitle")}
      titleClassName="ct"
      headClassName="ch"
      className="card pl-opponents"
    >
      {empty !== null ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <>
          <p className="inline-meta">{line}</p>
          <div className="tw scroll" style={{ maxHeight: 470 }}>
            <table className="dt plain headfix" id="opponents-table">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th
                      key={c.key}
                      aria-sort={sort?.key === c.key ? sort.direction : undefined}
                      onClick={() => setSort(nextSort(sort, c.key, "opponent"))}
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortOpponents(rows, sort).map((r) => (
                  <tr key={r.club.code} className={r.next ? "next" : undefined}>
                    {columns.map((c) => cell(c.key, r))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </CollapsibleSection>
  );
}
