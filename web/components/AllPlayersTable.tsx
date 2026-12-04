"use client";

import { useEffect, useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import PlayerPhoto from "@/components/PlayerPhoto";
import { useTipoffZone } from "@/components/TipoffTime";
import {
  COLUMNS,
  FIRST_SORT,
  cellText,
  firstDirection,
  isNumberColumn,
  phoneColumns,
  sortFromAddress,
  sortRows,
  type AllPlayersProps,
  type Column,
  type Sort,
  type TableRow,
} from "@/lib/all-players";
import { usePhone } from "@/lib/fold";
import { formatWeekday } from "@/lib/fixtures";

/** Rows a phone shows before "Show all" is tapped. */
const PHONE_ROWS = 30;

const PILLS = { out: { label: "Out", style: "st-out" }, doubtful: { label: "Doubtful", style: "st-doubt" } };

function PlayerCell({ row, zone }: { row: TableRow; zone: string | undefined }) {
  const pill = row.status ? PILLS[row.status] : null;
  return (
    <td>
      <span className="who">
        <PlayerPhoto name={row.name} src={row.photo} />
        <a href={row.href}>{row.name}</a>
        {pill && <span className={`pill ${pill.style}`}>{pill.label}</span>}
        {row.nextTipoff !== null && <span className="tag tag-day">{formatWeekday(row.nextTipoff, zone)}</span>}
      </span>
    </td>
  );
}

function Cell({ column, row, zone }: { column: Column; row: TableRow; zone: string | undefined }) {
  if (column.key === "name") return <PlayerCell row={row} zone={zone} />;
  if (column.key === "pos") return <td>{row.position ?? "–"}</td>;
  if (column.key === "club")
    return (
      <td>
        <span className="who end">
          <ClubCrest abbreviation={row.abbr} src={row.crest} size="sm" />
          {row.abbr}
        </span>
      </td>
    );
  if (!isNumberColumn(column)) return null;
  const shown = cellText(column, row);
  if (column.look === "hi") return <td className="hi">{shown}</td>;
  if (column.look === "bold")
    return (
      <td>
        <b>{shown}</b>
      </td>
    );
  return <td>{shown}</td>;
}

/**
 * The dashboard's "All players" section: one row per player with his season numbers, sortable by
 * any column. The built page holds the first-load order; `?sort=` in the address is read after
 * load. On a phone the leading columns change order and 30 rows show until "Show all" is tapped.
 */
export default function AllPlayersTable({ rows }: AllPlayersProps) {
  const zone = useTipoffZone();
  const phone = usePhone();
  const [sort, setSort] = useState<Sort>(FIRST_SORT);
  const [order, setOrder] = useState(rows);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    const asked = sortFromAddress(window.location.search);
    if (!asked) return;
    setSort(asked);
    setOrder(sortRows(rows, asked));
  }, [rows]);

  const press = (key: string) => {
    const next: Sort = { key, direction: sort.key === key ? (sort.direction === "descending" ? "ascending" : "descending") : firstDirection(key) };
    setSort(next);
    setOrder((current) => sortRows(current, next));
  };

  const columns = phone ? phoneColumns() : COLUMNS;
  const capped = phone && !showAll && order.length > PHONE_ROWS;
  const shown = capped ? order.slice(0, PHONE_ROWS) : order;

  return (
    <section id="all-players" className="players-section">
      <div className="rowbar players-head">
        <div>
          <div className="eyebrow">Player statistics</div>
          <h2 className="h1 players-title">All players</h2>
        </div>
        <span className="cs push">
          <b>{rows.length} players</b> · per-game averages · fantasy points = PIR +10% in a win · click a column to sort
        </span>
      </div>
      <div className="card flush">
        <div className="tw">
          <table className="dt sticky" id="players-table">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    title={c.title}
                    aria-sort={sort.key === c.key ? sort.direction : undefined}
                    onClick={() => press(c.key)}
                  >
                    {phone && c.key === "cr" ? "Cr" : c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.code}>
                  {columns.map((c) => (
                    <Cell key={c.key} column={c} row={r} zone={zone} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {capped && (
        <button type="button" className="morebtn players-more" onClick={() => setShowAll(true)}>
          Show all {order.length} players
        </button>
      )}
    </section>
  );
}
