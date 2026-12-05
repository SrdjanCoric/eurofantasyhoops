"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import AllPlayersFilters from "@/components/AllPlayersFilters";
import ClubCrest from "@/components/ClubCrest";
import DefenceVsPosition from "@/components/DefenceVsPosition";
import FollowSaveError from "@/components/FollowSaveError";
import Glossary from "@/components/Glossary";
import PlayerPhoto from "@/components/PlayerPhoto";
import { useScrollEdges } from "@/components/ScrollFade";
import { useTipoffZone } from "@/components/TipoffTime";
import {
  COLUMNS,
  FIRST_SORT,
  cellText,
  firstDirection,
  inView,
  isNumberColumn,
  phoneColumns,
  sortFromAddress,
  sortRows,
  tone,
  type AllPlayersProps,
  type Chip,
  type Column,
  type Sort,
  type TableRow,
} from "@/lib/all-players";
import { NO_FILTERS, clubChoices, hasRoles, passes, sortChoice, type Filters } from "@/lib/all-players-filters";
import { usePhone } from "@/lib/fold";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { useFollowed, type FollowSyncer } from "@/lib/use-followed";
import { formatWeekday } from "@/lib/fixtures";

/** Rows a phone shows before "Show all" is tapped. */
const PHONE_ROWS = 30;

/** The middle of the line beside the heading, per view. */
const STATS_LINE = "per-game averages · fantasy points = PIR +10% in a win";
const ANALYSIS_LINE = SHOW_PREDICTIONS ? "schedule, form and value measures built from fantasy points" : "form and value measures built from fantasy points";

const PILLS = { out: { label: "Out", style: "st-out" }, doubtful: { label: "Doubtful", style: "st-doubt" } };

type Star = { on: boolean; toggle: () => void };

function PlayerCell({ row, zone, star, phone }: { row: TableRow; zone: string | undefined; star: Star; phone: boolean }) {
  const pill = row.status ? PILLS[row.status] : null;
  const tag = row.data.consistency;
  return (
    <td>
      <span className="who">
        <button type="button" className="star" aria-label={`Follow ${row.name}`} aria-pressed={star.on} onClick={star.toggle}>
          {star.on ? "★" : "☆"}
        </button>
        <PlayerPhoto name={row.name} src={row.photo} />
        <a href={row.href}>{row.name}</a>
        <span className={`tag tag-${tag}`}>{tag.toUpperCase()}</span>
        {row.data.small_sample && <span className="tag-small">{phone ? "<8 GP" : "Small sample"}</span>}
        {pill && <span className={`pill ${pill.style}`}>{pill.label}</span>}
        {row.nextTipoff !== null && <span className="tag tag-day">{formatWeekday(row.nextTipoff, zone)}</span>}
      </span>
    </td>
  );
}

function Chips({ chips }: { chips: Chip[] }) {
  if (chips.length === 0) return <>–</>;
  return (
    <span className="n5">
      {chips.map((c, i) => (
        <i key={i} className={c.level === null ? "nd" : `f${c.level}`} title={c.title}>
          {c.text}
        </i>
      ))}
    </span>
  );
}

type CellProps = { column: Column; row: TableRow; zone: string | undefined; star: Star; phone: boolean; hidden: boolean };

function Cell({ column, row, zone, star, phone, hidden }: CellProps) {
  if (column.key === "name") return <PlayerCell row={row} zone={zone} star={star} phone={phone} />;
  if (column.key === "pos") return <td>{row.position ?? "–"}</td>;
  if (column.key === "club")
    return (
      <td>
        <span className="who end">
          <ClubCrest abbreviation={row.abbr} src={row.crest} size="sm" />
          {row.abbr}
        </span>
      </td>
    );
  if (column.key === "sched")
    return (
      <td hidden={hidden}>
        <Chips chips={row.next5} />
      </td>
    );
  if (!isNumberColumn(column)) return null;
  const shown = cellText(column, row);
  if (column.look === "hi") return <td className="hi">{shown}</td>;
  if (column.look === "bold")
    return (
      <td hidden={hidden}>
        <b>{shown}</b>
      </td>
    );
  if (column.format === "signed")
    return (
      <td hidden={hidden}>
        <span className={tone(column, row)}>{shown}</span>
      </td>
    );
  return <td hidden={hidden}>{shown}</td>;
}

/** The note above the table in the analysis view: what Next 5 means, with five sample chips. */
function AnalysisNote({ hidden }: { hidden: boolean }) {
  return (
    <div className="anote" hidden={hidden}>
      <b>Next 5</b> shows how hard each of the next five games is for this player. It comes from how many fantasy points
      the opponent gives up compared with an average opponent, measured on this season&apos;s results: 1 means the
      opponent should lift him about 8% or more above his average, 3 about his average, 5 about 9% or more below. A grey
      chip means the opponent has played too few games to tell. CAPITALS are home games and lower case away games. Hover
      a chip for the round.{" "}
      <span className="n5">
        {[1, 2, 3, 4, 5].map((level) => (
          <i key={level} className={`f${level}`}>
            {level}
          </i>
        ))}
      </span>
    </div>
  );
}

/**
 * The dashboard's "All players" section: one row per player with his season numbers, sortable by
 * any column. The built page holds the first-load order; `?sort=` in the address is read after
 * load. The filter bar hides the rows that fail a chosen filter; followed players are read from
 * the visitor's browser after load, and from his account once it is read when he is signed in. On a phone the leading columns change order and 30 of the
 * rows that pass show until "Show all" is tapped. The "Defence vs position" button swaps the players
 * table and its count line for the clubs table; the page always opens on the players. The "Fantasy
 * analysis" button shows the analysis columns instead of the statistic ones; both sets are in the
 * built page and the page always opens in the normal view.
 */
export default function AllPlayersTable({
  rows,
  defence,
  belowFilters,
  followSyncer,
}: AllPlayersProps & { belowFilters?: ReactNode; followSyncer?: FollowSyncer }) {
  const zone = useTipoffZone();
  const phone = usePhone();
  const [sort, setSort] = useState<Sort>(FIRST_SORT);
  const [order, setOrder] = useState(rows);
  const [showAll, setShowAll] = useState(false);
  const [dvp, setDvp] = useState(false);
  const [analysis, setAnalysis] = useState(false);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const clubs = useMemo(() => clubChoices(rows), [rows]);
  const { codes: followedCodes, toggle: toggleFollow, saveFailed } = useFollowed(followSyncer);
  const followed = useMemo(() => new Set(followedCodes), [followedCodes]);

  // The table scrolls inside its card, its header pinned and its bottom edge faded while rows hide below.
  const box = useRef<HTMLDivElement>(null);
  useScrollEdges(box);

  useEffect(() => {
    const asked = sortFromAddress(window.location.search);
    if (!asked) return;
    setSort(asked);
    setOrder(sortRows(rows, asked));
  }, [rows]);

  const sortBy = (next: Sort) => {
    setSort(next);
    setOrder((current) => sortRows(current, next));
  };
  const press = (key: string) =>
    sortBy({ key, direction: sort.key === key ? (sort.direction === "descending" ? "ascending" : "descending") : firstDirection(key) });

  const pressAnalysis = () => {
    setAnalysis(dvp || !analysis);
    setDvp(false);
  };

  const columns = phone ? phoneColumns() : COLUMNS;
  const passing = order.filter((r) => passes(r, filters, followed));
  const followedInTable = rows.filter((r) => followed.has(r.code)).length;
  const capped = phone && !showAll && passing.length > PHONE_ROWS;
  const shown = capped ? passing.slice(0, PHONE_ROWS) : passing;

  return (
    <section id="all-players" className="players-section">
      <AllPlayersFilters
        filters={filters}
        onChange={setFilters}
        clubs={clubs}
        roles={hasRoles(rows)}
        sort={sortChoice(sort)}
        onSort={(key) => sortBy({ key, direction: "descending" })}
        followed={followedInTable}
        analysis={analysis}
        onAnalysis={pressAnalysis}
      />
      {belowFilters}
      <div className="rowbar players-head">
        <div>
          <div className="eyebrow">{dvp ? "Matchups" : "Player statistics"}</div>
          <h2 className="h1 players-title">{dvp ? "Defence vs position" : "All players"}</h2>
        </div>
        <button type="button" className="pillbtn dvp-btn" aria-pressed={dvp} onClick={() => setDvp(!dvp)}>
          <span>{dvp ? "← All players" : "Defence vs position"}</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
          </svg>
        </button>
        <span className="cs push" hidden={dvp}>
          <b>{passing.length === rows.length ? `${rows.length} players` : `${passing.length} of ${rows.length} players`}</b> ·{" "}
          {analysis ? ANALYSIS_LINE : STATS_LINE} · click a column to sort
        </span>
      </div>
      <div id="p-players" hidden={dvp}>
        {SHOW_PREDICTIONS && <AnalysisNote hidden={!analysis} />}
        <div className="card flush">
          <div className="tw scroll players-scroll" ref={box}>
            <table className="dt sticky" id="players-table">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th
                      key={c.key}
                      hidden={!inView(c, analysis)}
                      title={c.title}
                      aria-sort={sort.key === c.key ? sort.direction : undefined}
                      onClick={() => press(c.key)}
                    >
                      {phone && c.key === "cr" ? "Cr" : c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.code}>
                    {columns.map((c) => (
                      <Cell
                        key={c.key}
                        column={c}
                        row={r}
                        zone={zone}
                        phone={phone}
                        hidden={!inView(c, analysis)}
                        star={{ on: followed.has(r.code), toggle: () => toggleFollow(r.code) }}
                      />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {passing.length === 0 && (
            <p className="empty">
              {filters.followedOnly && followedInTable === 0
                ? "You do not follow anyone yet. Click a star next to a player to follow him."
                : "No players match these filters."}
            </p>
          )}
        </div>
        {capped && (
          <button type="button" className="morebtn players-more" onClick={() => setShowAll(true)}>
            Show all {passing.length} players
          </button>
        )}
        <Glossary />
      </div>
      <DefenceVsPosition {...defence} hidden={!dvp} />
      <FollowSaveError message={saveFailed} />
    </section>
  );
}
