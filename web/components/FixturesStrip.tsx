"use client";

import { useRef, useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import ScrollingRow, { dupProps } from "@/components/ScrollingRow";
import TipoffTime from "@/components/TipoffTime";
import { roundLabel } from "@/lib/fixtures";

type Side = { abbr: string; crest: string | null };

export type StripGame = {
  /** games.json `id`, the last part of /match/<id>/. */
  id: string;
  home: Side;
  away: Side;
  date: string | null;
  /** Home then away, when the game has been played. */
  score: [number, number] | null;
};

export type FixturesStripProps = {
  latestRound: number | null;
  nextRound: number | null;
  /** The latest round's games, in the strip's order. */
  results: StripGame[];
  /** The next round's games, in the strip's order. */
  next: StripGame[];
};

type Kind = "results" | "next";

function Fixture({ game, dup }: { game: StripGame; dup: boolean }) {
  return (
    <a href={`/match/${game.id}/`} {...dupProps(dup, "fx")}>
      <ClubCrest abbreviation={game.home.abbr} src={game.home.crest} />
      {game.home.abbr}
      {game.score ? (
        <span className="t sc">{`${game.score[0]}–${game.score[1]}`}</span>
      ) : (
        <span className="t">
          <TipoffTime date={game.date} />
        </span>
      )}
      {game.away.abbr}
      <ClubCrest abbreviation={game.away.abbr} src={game.away.crest} />
    </a>
  );
}

/**
 * The "Results / Next round" switch and the scrolling list of games. Next round is chosen when the
 * page opens, so only that list is in the built page; the results are drawn when chosen.
 */
export default function FixturesStrip({ latestRound, nextRound, results, next }: FixturesStripProps) {
  const [kind, setKind] = useState<Kind>("next");
  const box = useRef<HTMLDivElement>(null);
  const games = kind === "results" ? results : next;
  const round = kind === "results" ? latestRound : nextRound;
  const choose = (chosen: Kind) => {
    setKind(chosen);
    if (box.current) box.current.scrollLeft = 0;
  };
  return (
    <>
      <div className="rowbar">
        <div className="ptabs" role="group" aria-label="Fixtures">
          <button type="button" aria-pressed={kind === "results"} onClick={() => choose("results")}>
            Results
          </button>
          <button type="button" aria-pressed={kind === "next"} onClick={() => choose("next")}>
            Next round
          </button>
        </div>
        <a className="btn sm push" href="/round-preview/">
          <span className="only-desk">Round preview</span>
          <span className="only-phone">Preview</span> →
        </a>
        <span className="btn sm">{roundLabel(round)}</span>
      </div>
      <div className="fxstrip" ref={box}>
        {round === null ? (
          <p className="fxnone">{kind === "results" ? "No results yet" : "No games scheduled"}</p>
        ) : (
          <ScrollingRow
            key={kind}
            renderItems={(dup) => games.map((g) => <Fixture key={`${dup}-${g.id}`} game={g} dup={dup} />)}
          />
        )}
      </div>
    </>
  );
}
