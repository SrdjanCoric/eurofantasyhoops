"use client";

import CollapsibleSection from "@/components/CollapsibleSection";
import type { ClubPageProps } from "@/lib/club-page";

/** The Overview's "Injury report" card: the club's players on the injury list, each with our note and its source. */
export default function ClubInjuries({ rows, summary }: ClubPageProps["injuries"]) {
  return (
    <CollapsibleSection
      id="cl-injuries"
      starts="closed"
      summary={summary}
      title="Injury report"
      titleClassName="ct"
      headClassName="ch"
      headExtra={
        <a className="backlink" href="/injuries/">
          Full report →
        </a>
      }
      className="card"
    >
      {rows.length === 0 ? (
        <p className="empty-line">No players listed.</p>
      ) : (
        <div className="irgrid">
          {rows.map((r) => (
            <div className="ir" key={r.code}>
              <span className="ps">{r.position}</span>
              <div>
                <div className="top">
                  <a href={r.href}>{r.name}</a>
                  <span className={`pill soft ${r.pill.style}`}>{r.pill.label}</span>
                </div>
                {r.applies !== null && <div className="mt">{r.applies}</div>}
                {r.note !== null && (
                  <p>
                    {r.note}
                    {r.source && (
                      <>
                        {" "}
                        <a className="mt" href={r.source.href} target="_blank" rel="noopener" title={`Source: ${r.source.host} (opens in a new tab)`}>
                          source
                        </a>
                      </>
                    )}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </CollapsibleSection>
  );
}
