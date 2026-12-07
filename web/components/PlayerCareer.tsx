"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import { usePhone } from "@/lib/fold";
import {
  CAREER_COLUMNS,
  CAREER_PHONE_ORDER,
  nextSort,
  oneDecimal,
  ordered,
  sortCareer,
  type CareerCardProps,
  type CareerKey,
  type CareerRow,
  type CareerTotalRow,
  type Sort,
} from "@/lib/player-career";
import { AS_WRITTEN, t } from "@/lib/text";

const LEFT = { textAlign: "left" } as const;

function cell(key: CareerKey, row: CareerRow) {
  switch (key) {
    case "season":
      return (
        <td key={key}>
          {row.season}
          {row.current && <i className="live" title={t("career.inProgress")} />}
        </td>
      );
    case "club":
      return (
        <td key={key}>
          <span className="who">
            <ClubCrest abbreviation={row.club.abbreviation} src={row.club.crest} size="sm" />
            <span {...{ [AS_WRITTEN]: "" }}>{row.club.abbreviation}</span>
          </span>
        </td>
      );
    case "games":
      return <td key={key}>{row.games}</td>;
    case "pir":
      return (
        <td key={key}>
          <span className="pirchip">{oneDecimal(row.pir)}</span>
        </td>
      );
    default:
      return <td key={key}>{oneDecimal(row[key])}</td>;
  }
}

function totalCell(key: CareerKey, total: CareerTotalRow) {
  if (key === "season") return <td key={key}>{t("career.total")}</td>;
  if (key === "club")
    return (
      <td key={key} style={LEFT}>
        {t("career.average")}
      </td>
    );
  return <td key={key}>{total[key]}</td>;
}

/** The player page's "Career season by season" card: one row per season and club, sortable, with the Career row always last. Closed at first on a phone. */
export default function PlayerCareer({ chip, kpis, rows, total, note, empty, summary }: CareerCardProps) {
  const [sort, setSort] = useState<Sort<CareerKey>>(null);
  const columns = ordered(CAREER_COLUMNS, CAREER_PHONE_ORDER, usePhone());
  return (
    <CollapsibleSection
      id="pl-career"
      starts="closed"
      summary={summary}
      title={
        <>
          {t("career.total")} <span className="r">{t("career.sub")}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={chip === null ? undefined : <span className="cs">{chip}</span>}
      className="card pl-career"
    >
      {empty !== null || total === null ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <>
          <div className="kpis boxed">
            {kpis.map((k) => (
              <div key={k.label}>
                <b>{k.value}</b>
                <span className={k.label === "Career PIR" ? "acc" : undefined}>{k.label}</span>
              </div>
            ))}
          </div>
          <div className="tw">
            <table className="dt plain" id="career-table">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th
                      key={c.key}
                      style={c.key === "club" ? LEFT : undefined}
                      aria-sort={sort?.key === c.key ? sort.direction : undefined}
                      onClick={() => setSort(nextSort(sort, c.key, "club"))}
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortCareer(rows, sort).map((r) => (
                  <tr key={r.key}>{columns.map((c) => cell(c.key, r))}</tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="total">{columns.map((c) => totalCell(c.key, total))}</tr>
              </tfoot>
            </table>
          </div>
          <p className="note" style={{ margin: "10px 0 0" }}>
            {note}
          </p>
        </>
      )}
    </CollapsibleSection>
  );
}
