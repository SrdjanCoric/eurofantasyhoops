import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPhoto from "@/components/PlayerPhoto";
import ShowMoreList from "@/components/ShowMoreList";
import type { RisingList, RisingMinutesProps } from "@/lib/rising-minutes";
import { t } from "@/lib/text";

/** One list: its first rows and "Show all" inside a box that scrolls once the rest are shown. */
function List({ id, heading, list, empty }: { id: string; heading: string; list: RisingList; empty: string }) {
  return (
    <div className="rm-list">
      <h3 id={id}>{heading}</h3>
      {list.rows.length === 0 ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <ShowMoreList
          className="list scroll rm-scroll"
          describedBy={id}
          more={list.more}
          rows={list.rows.map((r) => (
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
        />
      )}
    </div>
  );
}

/**
 * The dashboard's "Rising minutes" card: players whose minutes went up over their last 3 games,
 * and players who started lately after rarely starting, side by side (one under the other on a
 * phone). Each list opens on its five best places and shows the rest with "Show all", inside a box
 * of fixed height. A collapsible section on a phone.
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
        <List id="rm-up-title" heading={t("rising.up")} list={up} empty={empty} />
        <List id="rm-starters-title" heading={t("rising.starters")} list={starters} empty={empty} />
      </div>
      <p className="foot">{rule}</p>
    </CollapsibleSection>
  );
}
