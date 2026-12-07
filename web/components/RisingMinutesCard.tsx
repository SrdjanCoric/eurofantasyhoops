import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPhoto from "@/components/PlayerPhoto";
import type { RisingMinutesProps, RisingRow } from "@/lib/rising-minutes";
import { t } from "@/lib/text";

function List({ heading, rows, empty }: { heading: string; rows: RisingRow[]; empty: string }) {
  return (
    <div className="rm-list">
      <h3>{heading}</h3>
      {rows.length === 0 ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <div className="list">
          {rows.map((r) => (
            <a key={r.href} className="lr" href={r.href}>
              <PlayerPhoto name={r.name} src={r.photo} />
              <span className="txt">
                <span className="nm">{r.name}</span>
                <span className="mt">
                  {r.abbr} · {r.line}
                </span>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The dashboard's "Rising minutes" card: players whose minutes went up over their last 3 games,
 * and players who started lately after rarely starting, side by side (one under the other on a
 * phone). A collapsible section on a phone.
 */
export default function RisingMinutesCard({ up, starters, summary, empty, rule }: RisingMinutesProps) {
  return (
    <CollapsibleSection
      id="dash-rising"
      starts="closed"
      summary={summary}
      title={t("rising.title")}
      titleClassName="ct"
      headClassName="ch"
      className="card s12"
    >
      <div className="rm-lists">
        <List heading={t("rising.up")} rows={up} empty={empty} />
        <List heading={t("rising.starters")} rows={starters} empty={empty} />
      </div>
      <p className="foot">{rule}</p>
    </CollapsibleSection>
  );
}
