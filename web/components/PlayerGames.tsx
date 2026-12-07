"use client";

import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import { GAME_COLUMNS, NO_GAMES, nextGameSort, opponentText, sortGames, type GameSort, type GamesCardProps } from "@/lib/player-season";
import { numberText, whole as signedWhole } from "@/lib/minus";
import { t } from "@/lib/text";
import { resultLetter } from "@/lib/standings";

const whole = (value: number) => signedWhole(Math.round(value));
/** What a cell shows when the export has no value for it. */
const NONE = "–";
const count = (value: number | undefined) => (value === undefined ? NONE : whole(value));
const plusMinus = (value: number) => (Math.round(value) > 0 ? `+${whole(value)}` : whole(value));
const yesNo = (value: boolean | undefined, yes: string, no: string) => (value === undefined ? NONE : value ? yes : no);

/** The player page's "Game by game" card: every game he played, newest first, sortable by column. */
export default function PlayerGames({ rows, summary }: GamesCardProps) {
  const [sort, setSort] = useState<GameSort>(null);
  return (
    <CollapsibleSection
      id="pl-games"
      starts="closed"
      summary={summary}
      title={
        <>
          {t("games.title")} <span className="r">{t("games.sub")}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("games.scroll")}</span>}
      className="card"
    >
      {rows.length === 0 ? (
        <p className="empty-line">{NO_GAMES}</p>
      ) : (
        <div className="tw scroll" style={{ maxHeight: 372 }}>
          <table className="dt plain headfix" id="games-table">
            <thead>
              <tr>
                {GAME_COLUMNS.map((c) => (
                  <th
                    key={c.key}
                    style={c.key === "opponent" ? { textAlign: "left" } : undefined}
                    aria-sort={sort?.key === c.key ? sort.direction : undefined}
                    onClick={() => setSort(nextGameSort(sort, c.key))}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortGames(rows, sort).map((r) => (
                <tr key={`${r.round}-${r.opponent}`}>
                  <td>{t("round.short", { round: r.round })}</td>
                  <td style={{ textAlign: "left" }}>
                    <b>{opponentText(r)}</b>
                  </td>
                  <td>{numberText(r.minutes, 1)}</td>
                  <td>
                    {r.pir === null ? NONE : <span className="pirchip">{whole(r.pir)}</span>}
                  </td>
                  <td>{whole(r.points)}</td>
                  <td>{whole(r.rebounds)}</td>
                  <td>{whole(r.assists)}</td>
                  <td>{whole(r.steals)}</td>
                  <td>{whole(r.blocks)}</td>
                  <td>{r.fantasy_points == null ? NONE : numberText(r.fantasy_points, 1)}</td>
                  <td>{yesNo(r.won, resultLetter("W"), resultLetter("L"))}</td>
                  <td>{yesNo(r.started, t("common.yes"), t("common.no"))}</td>
                  <td>{count(r.turnovers)}</td>
                  <td>{count(r.fouls)}</td>
                  <td>{count(r.fouls_drawn)}</td>
                  <td>{count(r.three_made)}</td>
                  <td>{r.plus_minus == null ? NONE : plusMinus(r.plus_minus)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </CollapsibleSection>
  );
}
