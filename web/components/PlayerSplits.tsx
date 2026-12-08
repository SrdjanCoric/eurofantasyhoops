import type { CSSProperties } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import type { SplitsCardProps } from "@/lib/player-cards";
import { t } from "@/lib/text";

/** The player page's "Splits home/away · wins/losses" card: fixed rows, no sorting. Closed at first on a phone. */
export default function PlayerSplits({ rows, summary, standings }: SplitsCardProps) {
  // On a wide screen the rows stand in two halves side by side; the stylesheet needs the half's length.
  const half = Math.ceil(rows.length / 2);
  return (
    <CollapsibleSection
      id="pl-splits"
      starts="closed"
      summary={summary}
      title={
        <>
          {t("splits.title")} <span className="r">{t("splits.sub")}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">PIR · PTS</span>}
      className="card"
    >
      <div className="tw">
        <table className="dt plain" id="splits-table" style={{ "--half": half } as CSSProperties}>
          <thead>
            <tr>
              <th>{t("splits.col.split")}</th>
              <th>{t("splits.col.games")}</th>
              <th>PIR</th>
              <th>PTS</th>
              <th>{t("player.col.fpt")}</th>
            </tr>
            <tr className="dup" aria-hidden="true">
              <th>{t("splits.col.split")}</th>
              <th>{t("splits.col.games")}</th>
              <th>PIR</th>
              <th>PTS</th>
              <th>{t("player.col.fpt")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.label} className={i === half - 1 ? "colend" : undefined}>
                <td>
                  {r.label}
                  {r.smallSample && (
                    <>
                      {" "}
                      <span className="tag-small">{t("splits.small")}</span>
                    </>
                  )}
                </td>
                <td>{r.games}</td>
                <td>{r.pir === null ? "—" : <span className="pirchip">{r.pir}</span>}</td>
                <td>{r.points}</td>
                <td>{r.fantasyPoints}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {standings && <p className="foot">{standings}</p>}
    </CollapsibleSection>
  );
}
