"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import type { LockProps } from "@/components/LockedBlock";
import { PicksBlock } from "@/components/MemberBlocks";
import { AbsencesCard, PicksCard } from "@/components/RoundPreviewCards";
import type { PicksSource } from "@/lib/member-context";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { useTipoffZone } from "@/components/TipoffTime";
import {
  DASH,
  DIFFICULTY_COLUMNS,
  NO_ROUND,
  difficultySummary,
  formatGameTime,
  gamesSubheading,
  gamesSummary,
  keyGamesSummary,
  marginText,
  nextDifficultySort,
  sortDifficulty,
  winChanceText,
  type DifficultyRow,
  type DifficultySort,
  type PreviewClub,
  type PreviewGame,
  type RoundPreviewPageProps,
} from "@/lib/round-preview-page";

const clubHref = (club: PreviewClub) => `/club/${club.code.toLowerCase()}/`;

function TitleCard({ round }: { round: number | null }) {
  return (
    <section className="card pv-title">
      <div className="eyebrow">EuroLeague · Preview</div>
      <h1 className="h1">{round === null ? "Round preview" : `Round preview: Round ${round}`}</h1>
      {round === null && <p className="pv-none">{NO_ROUND}</p>}
    </section>
  );
}

/** A game as a row: the tip-off and, under it, `note` (the venue unless given). */
function GameRow({ game, zone, note = game.venue }: { game: PreviewGame; zone: string | undefined; note?: string | null }) {
  return (
    <a className="gm" href={`/match/${game.id}/`}>
      <span className="side">
        <ClubCrest abbreviation={game.home.abbr} src={game.home.crest} size="md" />
        <span className="nm">{game.home.name}</span>
      </span>
      <span className="mid">
        <span>{formatGameTime(game.date, zone)}</span>
        {note !== null && <small>{note}</small>}
      </span>
      <span className="side r">
        <span className="nm">{game.away.name}</span>
        <ClubCrest abbreviation={game.away.abbr} src={game.away.crest} size="md" />
      </span>
    </a>
  );
}

function Badge({ home, legend = false }: { home: boolean; legend?: boolean }) {
  return (
    <span className="ha" title={legend ? undefined : home ? "Home" : "Away"}>
      {home ? "H" : "A"}
    </span>
  );
}

function Circle({ level }: { level: number }) {
  return <span className={`fdr round f${level}`}>{level}</span>;
}

function Row({ row }: { row: DifficultyRow }) {
  return (
    <tr>
      <td>
        <a className="who" href={clubHref(row.team)}>
          <ClubCrest abbreviation={row.team.abbr} src={row.team.crest} />
          {row.team.name}
        </a>
      </td>
      <td>
        <Badge home={row.home} />
        <a href={clubHref(row.opponent)}>{row.opponent.name}</a>
      </td>
      <td>{row.level === null ? DASH : <Circle level={row.level} />}</td>
      <td>{winChanceText(row.winChance)}</td>
      <td>{row.margin === null ? DASH : <b>{marginText(row.margin)}</b>}</td>
    </tr>
  );
}

function DifficultyTable({ rows }: { rows: DifficultyRow[] }) {
  const [sort, setSort] = useState<DifficultySort>(null);
  return (
    <>
      <div className="tw">
        <table className="dt plain ctr tight" id="difficulty-table">
          <thead>
            <tr>
              {DIFFICULTY_COLUMNS.map((c) => (
                <th key={c.key} aria-sort={sort?.key === c.key ? sort.direction : undefined} onClick={() => setSort(nextDifficultySort(sort, c.key))}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortDifficulty(rows, sort).map((r) => (
              <Row key={r.team.code} row={r} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="legend pv-legend">
        Difficulty
        {[1, 2, 3, 4, 5].map((n) => (
          <Circle key={n} level={n} />
        ))}
        <span>1 easiest · 5 hardest</span>
        <span>
          <Badge home legend />
          home
        </span>
        <span>
          <Badge home={false} legend />
          away
        </span>
      </div>
    </>
  );
}

/**
 * The round preview page's sections: the title card, "Games of the round", "Opponent difficulty by
 * team", "For players", "Absences" and "Key games" (left out when no game qualifies). With no
 * preview round only the title card shows, with a line saying so. `picksLock` places the locked
 * "For players" card; without `picks` it asks for them in the browser when `picksSource` is given.
 * While predictions are hidden only the title card, "Games of the round" and "Absences" show.
 */
export default function RoundPreviewPage({
  round,
  games,
  difficulty,
  picks,
  absences,
  absencesSummary,
  injuriesUpdatedAt,
  keyGames,
  picksLock,
  picksSource,
}: RoundPreviewPageProps & { picksLock: LockProps; picksSource?: PicksSource }) {
  const zone = useTipoffZone();
  if (round === null) return <TitleCard round={null} />;
  return (
    <>
      <TitleCard round={round} />
      <CollapsibleSection
        id="pv-games"
        starts="open"
        summary={gamesSummary(games, zone)}
        title="Games of the round"
        titleClassName="ct"
        headClassName="ch"
        headExtra={<span className="cs">{gamesSubheading(games.length, zone)}</span>}
        className="card pv-games"
      >
        <div className="list gap">
          {games.map((g) => (
            <GameRow key={g.id} game={g} zone={zone} />
          ))}
        </div>
      </CollapsibleSection>
      {SHOW_PREDICTIONS && (
        <CollapsibleSection
          id="pv-difficulty"
          starts="closed"
          summary={difficultySummary(difficulty)}
          title="Opponent difficulty by team"
          titleClassName="ct"
          headClassName="ch"
          headExtra={<span className="cs">click a column to sort</span>}
          className="card pv-difficulty"
        >
          <p className="small muted pv-intro">
            Difficulty runs from 1 to 5 (1 is the easiest opponent). Win chance and expected margin in points are from each
            team&apos;s side. Sorted from the easiest opponent.
          </p>
          <DifficultyTable rows={difficulty} />
        </CollapsibleSection>
      )}
      {SHOW_PREDICTIONS &&
        (picks === null && picksSource ? <PicksBlock lock={picksLock} source={picksSource} /> : <PicksCard lock={picksLock} lists={picks} />)}
      <AbsencesCard clubs={absences} summary={absencesSummary} updatedAt={injuriesUpdatedAt} />
      {SHOW_PREDICTIONS && keyGames.length > 0 && (
        <CollapsibleSection
          id="pv-key"
          starts="closed"
          summary={keyGamesSummary(keyGames)}
          title="Key games"
          titleClassName="ct"
          headClassName="ch"
          className="card pv-key"
        >
          <p className="small muted pv-intro">
            First the games where both teams are in the top eight, then the closest games by expected margin. Three at most.
          </p>
          <div className="list gap">
            {keyGames.map((k) => (
              <GameRow key={k.game.id} game={k.game} zone={zone} note={k.note} />
            ))}
          </div>
        </CollapsibleSection>
      )}
    </>
  );
}
