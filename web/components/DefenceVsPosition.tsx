"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import {
  DEFENCE_COLUMNS,
  DEFENCE_FIRST_SORT,
  POSITIONS,
  defenceFirstDirection,
  rankBand,
  sortDefence,
  valueText,
  type DefenceProps,
  type DefenceRow,
  type DefenceSort,
} from "@/lib/defence-vs-position";

function Row({ row, ranked }: { row: DefenceRow; ranked: number }) {
  return (
    <tr>
      <td>
        <span className="who">
          <ClubCrest abbreviation={row.abbr} src={row.crest} />
          {row.name}
        </span>
      </td>
      {POSITIONS.map((p) => {
        const { value, rank } = row[p];
        return [
          <td key={p} className={rank === 1 ? "hi" : undefined}>
            {valueText(value)}
          </td>,
          <td key={`${p}-rank`}>{rank === null ? "–" : <span className={`fdr f${rankBand(rank, ranked)}`}>{rank}</span>}</td>,
        ];
      })}
      <td>{valueText(row.all)}</td>
    </tr>
  );
}

/**
 * The "Defence vs position" view of the dashboard's players section: every club with the fantasy
 * points it gives up per game to guards, forwards and centers, sortable by any column. `hidden`
 * keeps it in the built page while the Players view shows.
 */
export default function DefenceVsPosition({ rows, ranked, hidden }: DefenceProps & { hidden: boolean }) {
  const [sort, setSort] = useState<DefenceSort>(DEFENCE_FIRST_SORT);
  const order = sortDefence(rows, sort);
  const press = (key: DefenceSort["key"]) =>
    setSort({
      key,
      direction: sort.key === key ? (sort.direction === "descending" ? "ascending" : "descending") : defenceFirstDirection(key),
    });

  return (
    <div id="p-dvp" hidden={hidden}>
      <div className="card flush">
        <div className="tw">
          <table className="dt" id="dvp-table">
            <thead>
              <tr>
                {DEFENCE_COLUMNS.map((c) => (
                  <th key={c.key} aria-sort={sort.key === c.key ? sort.direction : undefined} onClick={() => press(c.key)}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {order.map((r) => (
                <Row key={r.club} row={r} ranked={ranked} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="foot">
        Fantasy points each club&apos;s opponents score per game, by position. Rank 1 gives up the most, so it is the
        softest defence for that position.
      </p>
    </div>
  );
}
