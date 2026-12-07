"use client";

import ArrowText from "@/components/ArrowText";
import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPhoto from "@/components/PlayerPhoto";
import { FIRST_STAT, fullListHref, type LeadersProps } from "@/lib/leaders";
import type { LeaderKey } from "@/lib/site-data";
import { t } from "@/lib/text";

/** The dashboard's "Season leaders" card: a statistic picker over its top five. A collapsible section on a phone. */
export default function SeasonLeadersCard({ stats, minimum }: LeadersProps) {
  const [key, setKey] = useState<LeaderKey>(FIRST_STAT);
  const chosen = stats.find((s) => s.key === key)!;
  return (
    <CollapsibleSection
      id="dash-leaders"
      starts="closed"
      summary={chosen.summary}
      title={t("leaders.title")}
      titleClassName="ct"
      headClassName="ch tight"
      headExtra={
        <select className="sel" aria-label={t("leaders.statistic")} value={key} onChange={(e) => setKey(e.target.value as LeaderKey)}>
          {stats.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      }
      className="card"
    >
      {chosen.rows.length === 0 ? (
        <p className="empty-line">{chosen.empty}</p>
      ) : (
        <div className="list">
          {chosen.rows.map((r) =>
            // A Best game row holds two links, the player and the match, so the row itself is not one.
            r.game ? (
              <div key={r.href} className="lr">
                <span className="rk">{r.rank}</span>
                <a className="who" href={r.href}>
                  <PlayerPhoto name={r.name} src={r.photo} />
                  <span className="nm">{r.name}</span>
                </a>
                <span className="mt">{r.abbr}</span>
                <a className="best-at" href={r.game.href}>
                  {r.game.text}
                </a>
                <span className="val">{r.value}</span>
              </div>
            ) : (
              <a key={r.href} className="lr" href={r.href}>
                <span className="rk">{r.rank}</span>
                <PlayerPhoto name={r.name} src={r.photo} />
                <span className="nm">{r.name}</span>
                <span className="mt">{r.abbr}</span>
                <span className="val">{r.value}</span>
              </a>
            ),
          )}
        </div>
      )}
      <p className="leaders-more">
        <span className="cs leaders-min">{minimum}</span>
        <a className="backlink" href={fullListHref(key)}>
          <ArrowText text={t("leaders.fullList")} />
        </a>
      </p>
    </CollapsibleSection>
  );
}
