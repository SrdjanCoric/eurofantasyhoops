"use client";

import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPhoto from "@/components/PlayerPhoto";
import ScrollFade from "@/components/ScrollFade";
import type { ValueBoardProps } from "@/lib/value-board";

/**
 * The dashboard's "Value board" card: fantasy points per credit, best first, over the season or
 * the last 5 games. Every visit starts on Season; the choice is not kept. A collapsible section on
 * a phone.
 */
export default function ValueBoardCard({ season, last5, empty, rule }: ValueBoardProps) {
  const [recent, setRecent] = useState(false);
  const { rows, summary } = recent ? last5 : season;
  return (
    <CollapsibleSection
      id="dash-value"
      starts="closed"
      summary={summary}
      title={
        <>
          Value board <span className="r">fantasy points per credit</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">best ratio</span>}
      className="card s6"
    >
      <div className="seg value-seg" role="group" aria-label="Value board games">
        <button type="button" aria-pressed={!recent} onClick={() => setRecent(false)}>
          Season
        </button>
        <button type="button" aria-pressed={recent} onClick={() => setRecent(true)}>
          Last 5
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <ScrollFade className="list scroll value-list">
          {rows.map((r) => (
            <a key={r.href} className="lr" href={r.href}>
              <PlayerPhoto name={r.name} src={r.photo} />
              <span className="nm">{r.name}</span>
              <span className="val mt">
                {r.credits} cr · {r.abbr}
              </span>
              <span className="valnum">{r.ratio}</span>
            </a>
          ))}
        </ScrollFade>
      )}
      <p className="leaders-more">
        <span className="cs leaders-min">{rule}</span>
        <a className="backlink" href="/prices/#coaches">
          Coaches →
        </a>
      </p>
    </CollapsibleSection>
  );
}
