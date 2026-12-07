"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import AllPlayersFilters from "@/components/AllPlayersFilters";
import ClubCrest from "@/components/ClubCrest";
import { useColumnSnap } from "@/components/ColumnSnap";
import DefenceVsPosition from "@/components/DefenceVsPosition";
import { useDragScroll } from "@/components/DragScroll";
import FollowSaveError from "@/components/FollowSaveError";
import Glossary from "@/components/Glossary";
import Hint from "@/components/Hint";
import PlayerPhoto from "@/components/PlayerPhoto";
import { useTipoffZone } from "@/components/TipoffTime";
import {
  COLUMNS,
  FIRST_SORT,
  PICKABLE_COLUMNS,
  cellText,
  firstDirection,
  isNumberColumn,
  inView,
  isShown,
  nextGameText,
  phoneColumns,
  readPickedColumns,
  sortFromAddress,
  sortRows,
  tone,
  writePickedColumns,
  type AllPlayersProps,
  type Chip,
  type Column,
  type ColumnKey,
  type Sort,
  type TableRow,
} from "@/lib/all-players";
import { NO_FILTERS, clubChoices, passes, sortChoice, type Filters } from "@/lib/all-players-filters";
import { usePhone } from "@/lib/fold";
import { statusPill } from "@/lib/injury-card";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { useFollowed, type FollowSyncer } from "@/lib/use-followed";
import { formatWeekday } from "@/lib/fixtures";
import { MISSING } from "@/lib/format-language";
import { t, textParts } from "@/lib/text";
import TextParts from "@/components/TextParts";

/** Rows a phone shows before "Show all" is tapped. */
const PHONE_ROWS = 30;

/** The middle of the line beside the heading, per view. */
const STATS_LINE = t("players.statsLine");
const ANALYSIS_LINE = SHOW_PREDICTIONS ? t("players.analysisLinePredictions") : t("players.analysisLine");

type Star = { on: boolean; toggle: () => void };

/** The name cell: star, photo, linked name, the small-sample tag and at most one injury-status tag. */
function PlayerCell({ row, star }: { row: TableRow; star: Star }) {
  const pill = row.status ? statusPill(row.status) : null;
  return (
    <td>
      <span className="who">
        <button type="button" className="star" aria-label={t("players.follow", { name: row.name })} aria-pressed={star.on} onClick={star.toggle}>
          {star.on ? "★" : "☆"}
        </button>
        <PlayerPhoto name={row.name} src={row.photo} />
        <a href={row.href}>{row.name}</a>
        {row.data.small_sample && <span className="tag-small">{t("players.smallSample")}</span>}
        {pill && <span className={`pill ${pill.style}`} title={row.statusHint ?? undefined}>{pill.label}</span>}
      </span>
    </td>
  );
}

function Chips({ chips }: { chips: Chip[] }) {
  if (chips.length === 0) return <>{MISSING}</>;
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

type CellProps = { column: Column; row: TableRow; zone: string | undefined; star: Star; hidden: boolean; sorted: boolean };

/** A cell; the sorted column's number cells carry the tint (`hi`) that goes with its heading's arrow. */
function Cell({ column, row, zone, star, hidden, sorted }: CellProps) {
  if (column.key === "name") return <PlayerCell row={row} star={star} />;
  if (column.key === "next")
    return (
      <td hidden={hidden} className="nextg">
        {nextGameText(row.nextGame, (iso) => formatWeekday(iso, zone))}
      </td>
    );
  if (column.key === "pos") return <td>{row.position ?? MISSING}</td>;
  if (column.key === "club")
    return (
      <td className="lcol">
        <span className="who">
          <ClubCrest abbreviation={row.abbr} src={row.crest} size="sm" />
          {row.abbr}
          {row.left && <small className="left-club">{t("players.left")}</small>}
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
  const className = sorted ? "hi" : undefined;
  if (column.format === "signed")
    return (
      <td hidden={hidden} className={className}>
        <span className={tone(column, row)}>{shown}</span>
      </td>
    );
  if (sorted)
    return (
      <td hidden={hidden} className={className}>
        {shown}
      </td>
    );
  if (column.look === "bold")
    return (
      <td hidden={hidden}>
        <b>{shown}</b>
      </td>
    );
  return <td hidden={hidden}>{shown}</td>;
}

/**
 * The "Columns" button and its list: a checkbox per normal-view column beyond the default ones,
 * and Reset. Closes on a second press, Escape, or a click outside it.
 */
function ColumnPicker({ picked, onChange }: { picked: ReadonlySet<ColumnKey>; onChange: (keys: ColumnKey[]) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // The list hangs from the button's left edge, so on a mid-width window it would pass the right edge.
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    el.style.left = "0px";
    const over = el.getBoundingClientRect().right - (window.innerWidth - 16);
    if (over > 0) el.style.left = `${-over}px`;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const toggle = (key: ColumnKey) =>
    onChange(PICKABLE_COLUMNS.map((c) => c.key).filter((k) => (k === key ? !picked.has(k) : picked.has(k))));
  return (
    <div className="colpick" ref={box}>
      <button type="button" className="pillbtn" aria-expanded={open} aria-controls="col-list" onClick={() => setOpen(!open)}>
        {t("players.columns")}
      </button>
      <div className="card colpick-list" id="col-list" ref={list} hidden={!open}>
        <div className="colpick-grid">
          {PICKABLE_COLUMNS.map((c) => (
            <label key={c.key} title={c.title}>
              <input type="checkbox" checked={picked.has(c.key)} onChange={() => toggle(c.key)} />
              {c.label}
            </label>
          ))}
        </div>
        <button type="button" className="btn sm ghost" onClick={() => onChange([])}>
          {t("players.resetColumns")}
        </button>
      </div>
    </div>
  );
}

/** The note above the table in the analysis view: what Next 5 means, with five sample chips. */
function AnalysisNote({ hidden }: { hidden: boolean }) {
  return (
    <div className="anote" hidden={hidden}>
      <TextParts parts={textParts("players.analysisNote", { next5: <b>{t("col.sched")}</b> })} />{" "}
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

const DVP_HASH = "#p-dvp";

/**
 * The dashboard's "All players" section: one row per player with his season numbers, sortable by
 * any column. The built page holds the first-load order; `?sort=` in the address is read after
 * load. The filter bar hides the rows that fail a chosen filter; followed players are read from
 * the visitor's browser after load, and from his account once it is read when he is signed in. On a phone the leading columns change order and 30 of the
 * rows that pass show until "Show all" is tapped. The "Defence vs position" button swaps the players
 * table, its count line and the filter bar for the clubs table; the page opens on the players unless the address
 * ends in #p-dvp, where the dashboard card's "Full table" link points. The "Fantasy
 * analysis" button shows the analysis columns instead of the statistic ones; both sets are in the
 * built page and the page always opens in the normal view. The normal view opens on ten columns;
 * the "Columns" button adds others, and the choice is kept in the visitor's browser. A player who
 * is Out keeps his row, dimmed.
 */
export default function AllPlayersTable({ rows, defence, followSyncer }: AllPlayersProps & { followSyncer?: FollowSyncer }) {
  const zone = useTipoffZone();
  const phone = usePhone();
  const [sort, setSort] = useState<Sort>(FIRST_SORT);
  const [order, setOrder] = useState(rows);
  const [showAll, setShowAll] = useState(false);
  const [dvp, setDvp] = useState(false);
  const [analysis, setAnalysis] = useState(false);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [picked, setPicked] = useState<ReadonlySet<ColumnKey>>(new Set());
  const clubs = useMemo(() => clubChoices(rows), [rows]);
  const { codes: followedCodes, toggle: toggleFollow, saveFailed } = useFollowed(followSyncer);
  const followed = useMemo(() => new Set(followedCodes), [followedCodes]);

  // The table scrolls inside its card, its header pinned and no edge faded (its scrollbars show
  // there is more); a mouse can drag it either way.
  const box = useRef<HTMLDivElement>(null);
  useColumnSnap(box, phone);
  useDragScroll(box);

  useEffect(() => setPicked(new Set(readPickedColumns())), []);

  // The dashboard card's "Full table" link points at #p-dvp, which is hidden until this view shows.
  useEffect(() => {
    const open = () => {
      if (window.location.hash !== DVP_HASH) return;
      setDvp(true);
      requestAnimationFrame(() => document.getElementById("all-players")?.scrollIntoView());
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  const leaveDvp = () => {
    // Dropping the hash on the way back lets the card's link open the table again.
    if (window.location.hash === DVP_HASH) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    setDvp(false);
  };
  const toggleDvp = () => (dvp ? leaveDvp() : setDvp(true));
  const pick = (keys: ColumnKey[]) => {
    setPicked(new Set(keys));
    writePickedColumns(keys);
  };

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

  // A sort picked from Sort by scrolls the table sideways, either way, to bring its column into view:
  // past the right edge, or hidden under the pinned Player column on the left.
  const reveal = useRef(false);
  useEffect(() => {
    if (!reveal.current) return;
    reveal.current = false;
    const scroller = box.current;
    const th = scroller?.querySelector<HTMLTableCellElement>("#players-table th[aria-sort]");
    if (!scroller || !th) return;
    if (th.cellIndex === 0) return;
    // Screen positions, so the page margin around the box does not count.
    const first = scroller.querySelector<HTMLElement>("#players-table th:first-child");
    const frame = scroller.getBoundingClientRect();
    const cell = th.getBoundingClientRect();
    const pinnedEnd = first ? first.getBoundingClientRect().right : frame.left;
    const boxEnd = frame.left + scroller.clientLeft + scroller.clientWidth;
    // On a phone only column starts are snap stops: a right-edge fit would be snapped back and cut the column off.
    const hiddenLeft = cell.left < pinnedEnd;
    if (hiddenLeft || (phone && cell.right > boxEnd)) scroller.scrollLeft = Math.max(0, scroller.scrollLeft + cell.left - pinnedEnd);
    else if (cell.right > boxEnd) scroller.scrollLeft = scroller.scrollLeft + cell.right - boxEnd;
  }, [sort]);
  const press = (key: string) =>
    sortBy({ key, direction: sort.key === key ? (sort.direction === "descending" ? "ascending" : "descending") : firstDirection(key) });

  const pressAnalysis = () => {
    setAnalysis(dvp || !analysis);
    leaveDvp();
  };

  const columns = phone ? phoneColumns() : COLUMNS;
  // A sorted column from the other view is shown as an extra one (see isShown).
  const sortedColumn = columns.find((c) => c.key === sort.key);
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
        sort={sortChoice(sort)}
        onSort={(key) => {
          reveal.current = true;
          sortBy({ key, direction: "descending" });
        }}
        followed={followedInTable}
        analysis={analysis}
        onAnalysis={pressAnalysis}
        hidden={dvp}
      />
      <div className="rowbar players-head">
        <div>
          <div className="eyebrow">{dvp ? t("players.matchups") : t("players.eyebrow")}</div>
          <h2 className="h1 players-title">{dvp ? t("players.dvp") : t("players.title")}</h2>
        </div>
        <button type="button" className="pillbtn dvp-btn" aria-pressed={dvp} onClick={toggleDvp}>
          <span>{dvp ? t("players.back") : t("players.dvp")}</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
          </svg>
        </button>
        {!dvp && !analysis && <ColumnPicker picked={picked} onChange={pick} />}
        <span className="cs push" hidden={dvp}>
          <TextParts
            parts={textParts("players.headLine", {
              count: (
                <b>
                  {passing.length === rows.length
                    ? t("players.count", { count: rows.length })
                    : t("players.countOf", { shown: passing.length, count: rows.length })}
                </b>
              ),
              line: analysis ? ANALYSIS_LINE : STATS_LINE,
            })}
          />
        </span>
      </div>
      <div id="p-players" hidden={dvp}>
        {SHOW_PREDICTIONS && <AnalysisNote hidden={!analysis} />}
        <div className="card flush">
          <div className="tw scroll players-scroll" ref={box} tabIndex={0} role="region" aria-label={t("players.title")}>
            <table
              className="dt sticky"
              id="players-table"
              data-view={analysis ? "analysis" : "stats"}
              data-extra={sortedColumn && !inView(sortedColumn, analysis) ? "" : undefined}
            >
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th
                      key={c.key}
                      hidden={!isShown(c, analysis, picked, sort.key)}
                      className={c.key === "club" ? "lcol" : undefined}
                      aria-sort={sort.key === c.key ? sort.direction : undefined}
                      onClick={() => press(c.key)}
                    >
                      <Hint text={c.title} sortable>
                        {phone && c.key === "cr" ? t("players.crShort") : c.label}
                      </Hint>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.code} data-code={r.code} className={r.status === "out" ? "out" : undefined}>
                    {columns.map((c) => (
                      <Cell
                        key={c.key}
                        column={c}
                        row={r}
                        zone={zone}
                        hidden={!isShown(c, analysis, picked, sort.key)}
                        sorted={sort.key === c.key}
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
                ? t("players.noFollowed")
                : t("players.noMatch")}
            </p>
          )}
        </div>
        {capped && (
          <button type="button" className="morebtn players-more" onClick={() => setShowAll(true)}>
            {t("players.showAll", { count: passing.length })}
          </button>
        )}
        <Glossary />
      </div>
      <DefenceVsPosition {...defence} hidden={!dvp} />
      <FollowSaveError message={saveFailed} />
    </section>
  );
}
