import { Fragment } from "react";
import PlayerPhoto from "@/components/PlayerPhoto";
import { tableGroups, type Shown, type TableCell } from "@/lib/compare";
import { SHOW_PREDICTIONS } from "@/lib/predictions";

function Cell({ cell }: { cell: TableCell }) {
  if (cell.kind === "tag") return <span className={`tag tag-${cell.tag}`}>{cell.tag.toUpperCase()}</span>;
  if (cell.kind === "next") {
    return (
      <span className="cellrow">
        {cell.text} {cell.level !== null && <span className={`fdr f${cell.level}`}>{cell.level}</span>}
      </span>
    );
  }
  return <>{cell.text}</>;
}

/** The comparison table: one column per filled slot, the best value of each row highlighted. */
export default function CompareTable({ shown, season }: { shown: Shown[]; season: string }) {
  const groups = tableGroups(shown);
  return (
    <section className="s7">
      <div className="card flush cmpcard">
        <div className="tw">
          <table className="dt sticky cmp" id="compare-table" data-nosort="">
            <thead>
              <tr>
                <th scope="col">Per game, season {season}</th>
                {shown.map((s) => (
                  <th scope="col" key={s.slot}>
                    <span className="who">
                      <PlayerPhoto name={s.player.name} src={s.player.photo} size="sm" />
                      {s.player.surname}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.title}>
                  <tr className="grp">
                    <td colSpan={shown.length + 1}>{g.title}</td>
                  </tr>
                  {g.rows.map((r) => (
                    <tr key={r.label}>
                      <td>{r.label}</td>
                      {r.cells.map((c, i) => (
                        <td key={shown[i].slot} className={r.best[i] ? "hi" : undefined}>
                          <Cell cell={c} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="foot">
        Highlighted = best of the players shown. For credits and turnovers, lower is better.
        {SHOW_PREDICTIONS && " Difficulty runs from 1 (easiest) to 5 (hardest)."} SAFE = steady scores, BAL = balanced, BOOM = big games mixed
        with poor ones.
      </p>
    </section>
  );
}
