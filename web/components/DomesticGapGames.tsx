"use client";

import { formatClock, formatDate } from "@/lib/fixtures";
import type { GapGame, GapTimes } from "@/lib/domestic";
import { useTipoffZone } from "./TipoffTime";
import { whole } from "@/lib/minus";

/** "3 Dec 22:45 to 10 Dec 20:45": Central European time in the built page, the visitor's zone once loaded. */
export function GapRange({ from, to }: Pick<GapTimes, "from" | "to">) {
  const zone = useTipoffZone();
  const at = (iso: string) => `${formatDate(iso, zone)} ${formatClock(iso, zone)}`;
  return <>{`${at(from)} to ${at(to)}`}</>;
}

/** A domestic game's "<day month>", in the same zone rule as every tip-off on the site. */
export function GameDay({ date }: { date: string }) {
  return <>{formatDate(date, useTipoffZone())}</>;
}

/** The club page's and dashboard's games in a gap: the game line, who played and who did not. */
export default function DomesticGapGames({ games }: { games: GapGame[] }) {
  return games.map((g) => (
    <div className="dom-game" key={`${g.round}-${g.date}`}>
      <p className="dom-line">
        R{g.round} · {g.home ? "v" : "at"} {g.opponent} · <GameDay date={g.date} /> · {g.result} {g.clubScore}–{g.opponentScore}
      </p>
      {g.played.length > 0 && (
        <ul className="dom-played">
          {g.played.map((p) => (
            <li key={p.code}>
              <a href={p.href}>{p.name}</a> {p.minutes} min, {whole(p.pir)} PIR
            </li>
          ))}
        </ul>
      )}
      {g.didNotPlay.length > 0 && (
        <p className="dom-dnp">
          Did not play:{" "}
          {g.didNotPlay.map((p, i) => (
            <span key={p.code}>
              {i > 0 && ", "}
              <a href={p.href}>{p.name}</a>
            </span>
          ))}
        </p>
      )}
    </div>
  ));
}
