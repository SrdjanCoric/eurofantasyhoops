"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import type { LockProps } from "@/components/LockedBlock";
import { AbsencesCard, PicksCard } from "@/components/RoundPreviewCards";
import SupportLine from "@/components/SupportLine";
import RoundNav from "@/components/RoundNav";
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
import type { RoundNav as RoundLinks } from "@/lib/round-pages";
import { AS_WRITTEN, t } from "@/lib/text";
import { localPath } from "@/lib/language";

const clubHref = (club: PreviewClub) => localPath(`/club/${club.code.toLowerCase()}/`);

function TitleCard({ round, progress = null, nav }: { round: number | null; progress?: string | null; nav?: RoundLinks }) {
  return (
    <section className="card pv-title">
      <div className="eyebrow">{t("roundPreview.eyebrow")}</div>
      <h1 className="h1">{round === null ? t("preview.title") : t("roundPreview.titleRound", { round })}</h1>
      {round === null && <p className="pv-none">{NO_ROUND}</p>}
      {progress !== null && <p className="pv-none">{progress}</p>}
      {nav && <RoundNav {...nav} />}
    </section>
  );
}

/** A game as a row: the tip-off and, under it, `note` (the venue unless given). */
function GameRow({ game, zone, note }: { game: PreviewGame; zone: string | undefined; note?: string }) {
  return (
    <a className="gm" href={localPath(`/match/${game.id}/`)}>
      <span className="side">
        <ClubCrest abbreviation={game.home.abbr} src={game.home.crest} size="md" />
        <span className="nm">{game.home.name}</span>
      </span>
      <span className="mid">
        <span>{formatGameTime(game.date, zone, game.hourConfirmed)}</span>
        {note !== undefined ? <small>{note}</small> : game.venue !== null && <small {...{ [AS_WRITTEN]: "" }}>{game.venue}</small>}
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
    <span className="ha" title={legend ? undefined : home ? t("roundPreview.home") : t("roundPreview.away")}>
      {home ? t("roundPreview.homeShort") : t("roundPreview.awayShort")}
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
        {t("roundPreview.legendLevel")}
        {[1, 2, 3, 4, 5].map((n) => (
          <Circle key={n} level={n} />
        ))}
        <span>{t("roundPreview.legendScale")}</span>
        <span>
          <Badge home legend />
          {t("roundPreview.legendHome")}
        </span>
        <span>
          <Badge home={false} legend />
          {t("roundPreview.legendAway")}
        </span>
      </div>
    </>
  );
}

/**
 * The round preview page's sections: the title card (saying how many games are left while the round
 * is in progress), "Games of the round", "Opponent difficulty by
 * team", "For players", "Absences" and "Key games" (left out when no game qualifies). With no
 * preview round only the title card shows, with a line saying so. "For players" draws `picks` in the
 * built page, open to everyone, unless `picksLock` makes it a locked block (accounts on).
 * While predictions are hidden only the title card, "Games of the round" and "Absences" show.
 * A round after the preview round (`future`) shows only the title card and its games.
 * A quiet "Support us" line sits right above "Absences".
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
  progress,
  future = false,
  picksLock,
  nav,
}: RoundPreviewPageProps & { picksLock?: LockProps; nav?: RoundLinks }) {
  const zone = useTipoffZone();
  if (round === null) return <TitleCard round={null} nav={nav} />;
  return (
    <>
      <TitleCard round={round} progress={progress} nav={nav} />
      <CollapsibleSection
        id="pv-games"
        starts="open"
        summary={gamesSummary(games, zone)}
        title={t("roundPreview.games")}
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
      {SHOW_PREDICTIONS && !future && (
        <CollapsibleSection
          id="pv-difficulty"
          starts="closed"
          summary={difficultySummary(difficulty)}
          title={t("roundPreview.difficulty")}
          titleClassName="ct"
          headClassName="ch"
          headExtra={<span className="cs">{t("roundPreview.clickToSort")}</span>}
          className="card pv-difficulty"
        >
          <p className="small muted pv-intro">
            {t("roundPreview.difficultyIntro")}
          </p>
          <DifficultyTable rows={difficulty} />
        </CollapsibleSection>
      )}
      {SHOW_PREDICTIONS && !future && <PicksCard lock={picksLock} lists={picks} />}
      <SupportLine />
      {!future && <AbsencesCard clubs={absences} summary={absencesSummary} updatedAt={injuriesUpdatedAt} />}
      {SHOW_PREDICTIONS && keyGames.length > 0 && (
        <CollapsibleSection
          id="pv-key"
          starts="closed"
          summary={keyGamesSummary(keyGames)}
          title={t("roundPreview.keyGames")}
          titleClassName="ct"
          headClassName="ch"
          className="card pv-key"
        >
          <p className="small muted pv-intro">
            {t("roundPreview.keyGamesIntro")}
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
