"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import {
  DEFENCE_COLUMNS,
  DEFENCE_FIRST_SORT,
  PIR_KEYS,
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
        <a className="who" href={row.href}>
          <ClubCrest abbreviation={row.abbr} src={row.crest} />
          {row.name}
        </a>
      </td>
      {PIR_KEYS.map((k) => {
        const { value, rank } = row.pir[k];
        return [
          <td key={k} className={rank === 1 ? "hi" : undefined}>
            {valueText(value)}
          </td>,
          <td key={`${k}-rank`}>
            {/* A colour says how soft a defence is; PIR scored is not a defence number, so its chip stays neutral. */}
            {rank === null ? "–" : <span className={k === "scored" ? "fdr nd" : `fdr f${rankBand(rank, ranked)}`}>{rank}</span>}
          </td>,
        ];
      })}
    </tr>
  );
}

/**
 * The "Defence vs position" view of the dashboard's players section: every club with the PIR it
 * scores and allows per game, and allows to guards, forwards and centers, each with its rank,
 * sortable by any column. `hidden` keeps it in the built page while the Players view shows.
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
        PIR per game from the games played. PIR scored is what the club&apos;s own players make; PIR allowed is what all its opponents make,
        and the vs columns what opposing guards, forwards and centers make. Rank 1 is the highest, so in PIR allowed and the vs columns it is the
        weakest defence.
      </p>
    </div>
  );
}
