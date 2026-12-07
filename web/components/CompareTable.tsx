import { Fragment } from "react";
import Hint from "@/components/Hint";
import NameWords from "@/components/NameWords";
import PlayerPhoto from "@/components/PlayerPhoto";
import { tableGroups, type Shown, type TableCell } from "@/lib/compare";
import { t } from "@/lib/text";

function Cell({ cell }: { cell: TableCell }) {
  if (cell.kind === "next") {
    return (
      <span className="cellrow">
        {cell.text} {cell.level !== null && <span className={`fdr f${cell.level}`}>{cell.level}</span>}
      </span>
    );
  }
  return <>{cell.text}</>;
}

/** The row headings' hover (long-press on a phone) texts, by label. */
const ROW_TITLES: Record<string, string> = {
  [t("compare.consistency")]: t("compare.consistencyTitle"),
};

/** A surname word this long may break near its middle with a hyphen on a phone, where four columns share the screen. */
const LONG_HEADING = 10;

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
                <th scope="col">{t("compare.perGameSeason", { season })}</th>
                {shown.map((s) => (
                  <th scope="col" key={s.slot}>
                    <span className="who" title={s.player.name}>
                      <PlayerPhoto name={s.player.name} src={s.player.photo} size="sm" />
                      <NameWords name={s.player.surname} split={LONG_HEADING} />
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
                      <td>
                        <Hint text={ROW_TITLES[r.label]}>{r.label}</Hint>
                      </td>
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
      <p className="foot">Highlighted = best of the players shown.</p>
    </section>
  );
}
