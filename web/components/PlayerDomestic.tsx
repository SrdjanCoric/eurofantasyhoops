"use client";

import CollapsibleSection from "@/components/CollapsibleSection";
import { NOT_PLAYED, type PlayerDomesticProps } from "@/lib/domestic";
import { GameDay, GapRange } from "./DomesticGapGames";
import { numberText, whole } from "@/lib/minus";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The player page's "Domestic league" card: his league season, last five games and the games in his club's gap. Closed at first on a phone. */
export default function PlayerDomestic({ summary, empty, league, leagueCount, season, last5, footnote, gap }: PlayerDomesticProps) {
  return (
    <CollapsibleSection
      id="pl-domestic"
      starts="closed"
      summary={summary}
      title="Domestic league"
      titleClassName="ct"
      headClassName="ch"
      className="card pl-domestic"
    >
      {empty !== null ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <>
          <p className="inline-meta">{plural(leagueCount, "league", "leagues")}</p>
          <p className="inline-meta">
            <b>{league}</b>
            {season && ` · ${plural(season.games, "game", "games")} this season · average ${numberText(season.pir, 1)} PIR, ${numberText(season.minutes, 1)} MIN`}
          </p>
          {season === null ? (
            <p className="empty-line">{NOT_PLAYED}</p>
          ) : (
            <>
              <div className="tw">
                <table className="dt plain" id="domestic-table">
                  <thead>
                    <tr>
                      <th>Last 5</th>
                      <th>Min</th>
                      <th>PIR</th>
                      <th>PTS</th>
                      <th>REB</th>
                      <th>AST</th>
                    </tr>
                  </thead>
                  <tbody>
                    {last5.map((g) => (
                      <tr key={`${g.round}-${g.date}`}>
                        <td>
                          R{g.round} · {g.opponent}{" "}
                          <span className="muted dom-day">
                            <GameDay date={g.date} />
                          </span>
                        </td>
                        <td>{g.minutes}</td>
                        <td>
                          <b>{whole(g.pir)}</b>
                        </td>
                        <td>{g.points}</td>
                        <td>{g.rebounds}</td>
                        <td>{g.assists}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {footnote && <p className="foot">{footnote}</p>}
            </>
          )}
          {gap && (
            <div className="dom-gap">
              <p className="inline-meta">
                <span className="lab">Between rounds</span> · before R{gap.nextRound} · <GapRange from={gap.from} to={gap.to} />
              </p>
              {gap.games.length > 0 ? (
                <ul className="dom-list">
                  {gap.games.map((g) => (
                    <li key={`${g.round}-${g.date}`}>
                      R{g.round} · {g.opponent} · <GameDay date={g.date} /> ·{" "}
                      {g.played ? `${g.played.minutes} min, ${whole(g.played.pir)} PIR` : "did not play"}
                    </li>
                  ))}
                </ul>
              ) : (
                !gap.clubPlayed && <p className="foot">{gap.club} played no domestic game in this gap.</p>
              )}
            </div>
          )}
        </>
      )}
    </CollapsibleSection>
  );
}
