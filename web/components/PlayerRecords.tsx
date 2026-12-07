import CollapsibleSection from "@/components/CollapsibleSection";
import type { RecordsCardProps } from "@/lib/player-records";
import { t } from "@/lib/text";

const TONE = { up: "up-t", down: "dn-t" } as const;

/** The player page's "Season records form vs average" card: four highs and five fixed form rows, no sorting. Closed at first on a phone. */
export default function PlayerRecords({ chip, kpis, rows, summary }: RecordsCardProps) {
  return (
    <CollapsibleSection
      id="pl-records"
      starts="closed"
      summary={summary}
      title={
        <>
          {t("records.title")} <span className="r">{t("records.sub")}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{chip}</span>}
      className="card"
    >
      <div className="kpis">
        {kpis.map((k) => (
          <div key={k.label}>
            <b>{k.value}</b>
            <span>{k.label}</span>
          </div>
        ))}
      </div>
      <div className="tw">
        <table className="dt plain" id="form-table">
          <thead>
            <tr>
              <th>{t("records.col.stat")}</th>
              <th>{t("career.col.season")}</th>
              <th>{t("player.kpi.last", { count: 5 })}</th>
              <th>{t("records.col.change")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.stat}>
                <td>{r.stat}</td>
                <td>{r.season}</td>
                <td>{r.last5}</td>
                <td>
                  <b className={r.tone ? TONE[r.tone] : undefined}>{r.change}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </CollapsibleSection>
  );
}
