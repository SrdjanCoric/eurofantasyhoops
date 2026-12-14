"use client";

import { useState, type MouseEvent } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import { useFoldPage } from "@/components/FoldPage";
import Tiles from "@/components/Tiles";
import type { MinutesLast, MinutesCardProps } from "@/lib/player-cards";
import { t } from "@/lib/text";

const CHIP = { up: "cs up-t", down: "cs dn-t" } as const;
const PANEL = "pl-minutes-last";
/** The Game by game card and its table, which "All games" opens and scrolls to. */
const GAMES_CARD = "pl-games";
const GAMES_TABLE = "games-table";

/** The games behind "Min · last 5", newest first, with his season average marked on the bars. */
function LastGames({ last, open }: { last: MinutesLast; open: boolean }) {
  const { registry } = useFoldPage();
  const allGames = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    // On a phone the Game by game card may be shut: open it, then go to its table once it shows.
    registry.open(GAMES_CARD);
    requestAnimationFrame(() => document.getElementById(GAMES_TABLE)?.scrollIntoView({ block: "start" }));
  };
  return (
    <div className="behind" id={PANEL} hidden={!open}>
      <table className="gb">
        <caption className="sr-only">{last.caption}</caption>
        <tbody>
          {last.games.map((g, i) => (
            // A double-round week has two games in one round: the list is per game.
            <tr key={i}>
              <th scope="row">{g.round}</th>
              <td className="gb-opp">
                {g.opponent}
                {g.bench && (
                  <>
                    {" "}
                    <span className="gb-tag">{t("player.min.bench")}</span>
                  </>
                )}
              </td>
              <td className="gb-bar" aria-hidden="true">
                {g.bar !== null && <i style={{ width: `${g.bar}%` }} />}
                {last.average && <span className="gb-avg" style={{ left: `${last.average.at}%` }} />}
              </td>
              <td className="gb-val">{g.minutes}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="gb-foot">
        {last.average && (
          <span>
            <i className="gb-mark" aria-hidden="true" />
            {last.average.text}
          </span>
        )}
        <a href={`#${GAMES_TABLE}`} onClick={allGames}>
          {t("player.min.allGames")} <span aria-hidden="true">↓</span>
        </a>
      </p>
    </div>
  );
}

/**
 * The player page's "Minutes" card. A collapsible section on a phone, closed at first. Its
 * "Min · last 5" tile opens the games behind that number under the tiles; the built page has
 * that list shut.
 */
export default function PlayerMinutes({ tiles, chip, summary, last }: MinutesCardProps) {
  const [open, setOpen] = useState(false);
  return (
    <CollapsibleSection
      id="pl-minutes"
      starts="closed"
      summary={summary}
      title={t("player.minutes")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={chip === null ? undefined : <span className={chip.tone ? CHIP[chip.tone] : "cs"}>{chip.text}</span>}
      className="card"
    >
      <Tiles tiles={tiles} toggle={last ? { index: 0, open, controls: PANEL, onToggle: () => setOpen((o) => !o) } : undefined} />
      {last && <LastGames last={last} open={open} />}
    </CollapsibleSection>
  );
}
