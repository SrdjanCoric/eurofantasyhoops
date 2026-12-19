"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import Hint from "@/components/Hint";
import {
  DEFENCE_COLUMNS,
  DEFENCE_FIRST_SORT,
  DEFENCE_WINDOWS,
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
import { MISSING } from "@/lib/format-language";
import { t } from "@/lib/text";

const LABEL: Record<DefenceWindow, string> = { pir: t("defence.season"), last5: t("defence.last5"), last3: t("defence.last3") };

/** The line under the table: what the numbers are, and which games they count. */
const FOOT: Record<DefenceWindow, string> = { pir: t("defence.sub.pir"), last5: t("defence.sub.last5"), last3: t("defence.sub.last3") };

function Row({ row, ranked, view }: { row: DefenceRow; ranked: number; view: DefenceWindow }) {
  const note = gamesNote(row, view);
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
            {rank === null ? MISSING : <span className={k === "scored" ? "fdr nd" : `fdr f${rankBand(rank, ranked)}`}>{rank}</span>}
          </td>,
        ];
      })}
    </tr>
  );
}

/**
 * The "Defence vs position" view of the dashboard's players section: every club with the PIR it
 * scores and allows per game, and allows to guards, forwards and centers, each with its rank,
 * sortable by any column, over the season, the last 5 or the last 3 games. The switch is the All
 * players switch's pill, and its own choice: it does not follow that one. `hidden` keeps it in the
 * built page while the Players view shows.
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
      <div className="seg games-seg dvp-window" role="group" aria-label={t("defence.window")}>
        {DEFENCE_WINDOWS.map((w) => (
          <button key={w} type="button" aria-pressed={view === w} onClick={() => setView(w)}>
            {LABEL[w]}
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
                    <Hint text={c.title} sortable>
                      {c.label}
                    </Hint>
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
      <p className="foot">{FOOT[view]}</p>
    </div>
  );
}
