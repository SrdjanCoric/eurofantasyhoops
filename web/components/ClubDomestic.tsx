"use client";

import CollapsibleSection from "@/components/CollapsibleSection";
import NameWords from "@/components/NameWords";
import type { ClubDomesticProps } from "@/lib/domestic";
import DomesticGapGames, { GapRange } from "./DomesticGapGames";
import { numberText } from "@/lib/minus";

/** The club page's "Domestic league" card, below the tabs: the roster's league averages and the games in the club's gap. Closed at first on a phone. */
export default function ClubDomestic({ summary, league, empty, players, gap }: ClubDomesticProps) {
  return (
    <CollapsibleSection
      id="cl-domestic"
      starts="closed"
      summary={summary}
      title={
        <>
          Domestic league
          {league !== null && (
            <>
              {" "}
              <span className="r">{league}</span>
            </>
          )}
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      className="card cl-domestic"
    >
      {empty !== null ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <div className="domgrid">
          <div>
            <h3>Players</h3>
            <div className="tw">
              <table className="dt plain tight" id="domestic-players">
                <thead>
                  <tr>
                    <th>Player</th>
                    <th>GP</th>
                    <th>Min</th>
                    <th>PIR</th>
                    <th>Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {players.map((p) => (
                    <tr key={p.code}>
                      <td>
                        <a href={p.href}>
                          <NameWords name={p.name} />
                        </a>
                      </td>
                      <td>{p.games}</td>
                      <td>{numberText(p.minutes, 1)}</td>
                      <td>
                        <b>{numberText(p.pir, 1)}</b>
                      </td>
                      <td>{numberText(p.points, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {gap && (
            <div>
              <h3>Between rounds</h3>
              <div className="cs">
                Before R{gap.nextRound} · <GapRange from={gap.from} to={gap.to} />
              </div>
              {gap.games.length > 0 ? (
                <DomesticGapGames games={gap.games} />
              ) : (
                <p className="small muted dom-none">The club played no domestic game in this gap.</p>
              )}
            </div>
          )}
        </div>
      )}
    </CollapsibleSection>
  );
}
