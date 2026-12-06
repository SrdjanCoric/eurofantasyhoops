"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import {
  DEFENCE_COLUMNS,
  DEFENCE_FIRST_SORT,
  PIR_KEYS,
  defenceFirstDirection,
  gamesNote,
  rankBand,
  sortDefence,
  valueText,
  type DefenceProps,
  type DefenceRow,
  type DefenceSort,
  type DefenceWindow,
} from "@/lib/defence-vs-position";

const WINDOWS: { id: DefenceWindow; label: string }[] = [
  { id: "pir", label: "Season" },
  { id: "last5", label: "Last 5" },
];

function Row({ row, ranked, view }: { row: DefenceRow; ranked: number; view: DefenceWindow }) {
  const note = view === "last5" ? gamesNote(row.last5Games) : null;
  return (
    <tr>
      <td>
        <a className="who" href={row.href}>
          <ClubCrest abbreviation={row.abbr} src={row.crest} />
          {row.name}
        </a>
        {note && <> <small className="dvp-n">{note}</small></>}
      </td>
      {PIR_KEYS.map((k) => {
        const { value, rank } = row[view][k];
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
 * sortable by any column, over the season or the last 5 games. `hidden` keeps it in the built page
 * while the Players view shows.
 */
export default function DefenceVsPosition({ rows, ranked, hidden }: DefenceProps & { hidden: boolean }) {
  const [sort, setSort] = useState<DefenceSort>(DEFENCE_FIRST_SORT);
  const [view, setView] = useState<DefenceWindow>("pir");
  const order = sortDefence(rows, sort, view);
  const press = (key: DefenceSort["key"]) =>
    setSort({
      key,
      direction: sort.key === key ? (sort.direction === "descending" ? "ascending" : "descending") : defenceFirstDirection(key),
    });

  return (
    <div id="p-dvp" hidden={hidden}>
      <div className="seg dvp-window" role="group" aria-label="Games counted">
        {WINDOWS.map((w) => (
          <button key={w.id} type="button" aria-pressed={view === w.id} onClick={() => setView(w.id)}>
            {w.label}
          </button>
        ))}
      </div>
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
                <Row key={r.club} row={r} ranked={ranked[view]} view={view} />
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
