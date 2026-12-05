"use client";

import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import type { DomesticDashboardProps } from "@/lib/domestic";
import DomesticGapGames from "./DomesticGapGames";

/** The dashboard's "Domestic leagues between rounds" card: one block per covered club that played in its gap. Closed at first on a phone. */
export default function DomesticDashboard({ summary, nextRound, blocks, empty, coverage }: DomesticDashboardProps) {
  return (
    <CollapsibleSection
      id="dash-domestic"
      starts="closed"
      summary={summary}
      title={
        <>
          Domestic leagues between rounds
          {nextRound !== null && (
            <>
              {" "}
              <span className="r">before R{nextRound}</span>
            </>
          )}
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      className="card dash-domestic"
    >
      {empty !== null ? (
        <p className="small muted dom-none">{empty}</p>
      ) : (
        <div className="dom-clubs">
          {blocks.map((b) => (
            <div className="dom-club" key={b.code}>
              <div className="dom-club-head">
                <ClubCrest abbreviation={b.abbreviation} src={b.crest} /> <b>{b.name}</b> <span className="muted">{b.league}</span>
              </div>
              <DomesticGapGames games={b.games} />
            </div>
          ))}
        </div>
      )}
      <p className="small muted dom-cover">{coverage}</p>
    </CollapsibleSection>
  );
}
