"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import AllPlayersFilters from "@/components/AllPlayersFilters";
import ClubCrest from "@/components/ClubCrest";
import { useColumnSnap } from "@/components/ColumnSnap";
import DefenceVsPosition from "@/components/DefenceVsPosition";
import { useDragScroll } from "@/components/DragScroll";
import FollowSaveError from "@/components/FollowSaveError";
import Glossary from "@/components/Glossary";
import { useHeaderDrag } from "@/components/HeaderDrag";
import Hint from "@/components/Hint";
import PlayerPhoto from "@/components/PlayerPhoto";
import { useTipoffZone } from "@/components/TipoffTime";
import {
  FIRST_SORT,
  PICKABLE_KEYS,
  cellText,
  columnHelp,
  defaultOrder,
  firstDirection,
  forgetPickedColumns,
  isNumberColumn,
  inView,
  isShown,
  moveColumn,
  nextGameText,
  phoneColumns,
  defaultHidden,
  readHidden,
  readOrder,
  sameOrder,
  saveHidden,
  saveOrder,
  sortFromAddress,
  sortRows,
  stepColumn,
  tableColumns,
  tone,
  type AllPlayersProps,
  type Chip,
  type Column,
  type ColumnKey,
  type Sort,
  type TableRow,
} from "@/lib/all-players";
import { NO_FILTERS, clubChoices, passes, sortChoice, type Filters } from "@/lib/all-players-filters";
import { isPhoneNow, usePhone } from "@/lib/fold";
import { statusPill } from "@/lib/injury-card";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { useFollowed, type FollowSyncer } from "@/lib/use-followed";
import { formatWeekday } from "@/lib/fixtures";
import { MISSING } from "@/lib/format-language";
import { t, textParts } from "@/lib/text";
import TextParts from "@/components/TextParts";

/** Rows a phone shows before "Show all" is tapped. */
const PHONE_ROWS = 30;

type Star = { on: boolean; toggle: () => void };

/**
 * The name cell: star, photo, linked name, the small-sample tag and at most one injury-status tag.
 * With `sub` (a phone with Pos or Club hidden) his position and club sit in a small line under the
 * name, as in the price table.
 */
function PlayerCell({ row, star, sub }: { row: TableRow; star: Star; sub: boolean }) {
  const pill = row.status ? statusPill(row.status) : null;
  return (
    <td>
      <span className="who">
        <button type="button" className="star" aria-label={t("players.follow", { name: row.name })} aria-pressed={star.on} onClick={star.toggle}>
          {star.on ? "★" : "☆"}
        </button>
        <PlayerPhoto name={row.name} src={row.photo} />
        <a href={row.href}>{row.name}</a>
        {sub && <span className="sub">{row.position ? t("prices.sub", { first: row.position, second: row.abbr }) : row.abbr}</span>}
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

type CellProps = { column: Column; row: TableRow; zone: string | undefined; star: Star; hidden: boolean; sorted: boolean; sub: boolean };

/** A cell; the sorted column's number cells carry the tint (`hi`) that goes with its heading's arrow. */
function Cell({ column, row, zone, star, hidden, sorted, sub }: CellProps) {
  if (column.key === "name") return <PlayerCell row={row} star={star} sub={sub} />;
  if (column.key === "next")
    return (
      <td hidden={hidden} className="nextg">
        {nextGameText(row.nextGame, (iso) => formatWeekday(iso, zone))}
      </td>
    );
  if (column.key === "pos") return <td hidden={hidden}>{row.position ?? MISSING}</td>;
  if (column.key === "club")
    return (
      <td hidden={hidden} className="lcol">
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

type PickerProps = {
  /** The columns it offers, in the table's current order. */
  columns: Column[];
  hidden: ReadonlySet<ColumnKey>;
  onToggle: (key: ColumnKey) => void;
  onReset: () => void;
};

/**
 * The "Columns" button and its menu: a checkbox per normal-view column but Player, in the table's
 * order, and "Reset columns". Closes on a second press, Escape, or a click outside it.
 */
function ColumnPicker({ columns, hidden, onToggle, onReset }: PickerProps) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // The menu hangs from the button's left edge, so on a narrow window it would pass the right edge;
  // measured on opening and again whenever the window is resized while it is open.
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    const fit = () => {
      el.style.left = "0px";
      const over = el.getBoundingClientRect().right - (window.innerWidth - 16);
      if (over > 0) el.style.left = `${-over}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // A focused checkbox is about to be hidden: the focus goes back to the button, not the page.
      if (list.current?.contains(document.activeElement)) button.current?.focus();
      setOpen(false);
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="colpick" ref={box}>
      <button type="button" ref={button} className="pillbtn" aria-expanded={open} aria-controls="col-list" onClick={() => setOpen(!open)}>
        {t("players.columns")}
      </button>
      <div className="card colpick-list" id="col-list" ref={list} hidden={!open}>
        <div className="colpick-grid">
          {columns.map((c) => (
            <label key={c.key}>
              <input type="checkbox" checked={!hidden.has(c.key)} onChange={() => onToggle(c.key)} />
              <Hint text={columnHelp(c)} control>
                {c.label}
              </Hint>
            </label>
          ))}
        </div>
        <button type="button" className="btn sm ghost" onClick={onReset}>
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
 * table and the filter bar for the clubs table; the page opens on the players unless the address
 * ends in #p-dvp, where the dashboard card's "Full table" link points. The "Fantasy
 * analysis" button shows the analysis columns instead of the statistic ones; both sets are in the
 * built page and the page always opens in the normal view. The normal view opens on all its
 * columns; its "Columns" button (on every screen size) hides or shows any of them but Player, and
 * "Reset columns" there brings them all back in the default order. The analysis view always shows
 * all its columns. On a desktop a mouse drag of a header (or Alt+← / Alt+→ on a focused one)
 * moves its column, the Player column staying first; each view's order, and the normal view's
 * ticked columns, are kept in the visitor's browser. The analysis view's "Reset column order"
 * shows while its order has changed. A phone always uses its own column order. A player who is Out
 * keeps his row, dimmed. A phone keeps its own ticked columns and starts with Pos and Club unticked,
 * showing them as a small line under each name instead.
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
  // Each view's desktop column order: the default in the built page, the visitor's own after load.
  const [orders, setOrders] = useState(() => ({ stats: defaultOrder(false), analysis: defaultOrder(true) }));
  // The normal view's unticked columns, a desktop's and a phone's: each screen's default in the
  // built page (none; Pos and Club on a phone), the visitor's own after load.
  const [hiddenSets, setHiddenSets] = useState<{ desk: ReadonlySet<ColumnKey>; phone: ReadonlySet<ColumnKey> }>(() => ({
    desk: new Set(defaultHidden(false)),
    phone: new Set(defaultHidden(true)),
  }));
  const hidden = phone ? hiddenSets.phone : hiddenSets.desk;
  const setHidden = (update: (current: ReadonlySet<ColumnKey>) => ReadonlySet<ColumnKey>) =>
    setHiddenSets((sets) => (phone ? { ...sets, phone: update(sets.phone) } : { ...sets, desk: update(sets.desk) }));
  const clubs = useMemo(() => clubChoices(rows), [rows]);
  const { codes: followedCodes, toggle: toggleFollow, saveFailed } = useFollowed(followSyncer);
  const followed = useMemo(() => new Set(followedCodes), [followedCodes]);

  // The table scrolls inside its card, its header pinned and no edge faded (its scrollbars show
  // there is more); a mouse can drag it either way.
  const box = useRef<HTMLDivElement>(null);
  useColumnSnap(box, phone);
  // On a desktop a header press belongs to the column drag, not the box's.
  useDragScroll(box, phone ? undefined : "thead");

  useEffect(() => {
    forgetPickedColumns();
    setOrders({ stats: readOrder(false), analysis: readOrder(true) });
    setHiddenSets({ desk: new Set(readHidden(false)), phone: new Set(readHidden(true)) });
  }, []);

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

  const viewOrder = analysis ? orders.analysis : orders.stats;
  const reorder = (next: ColumnKey[]) => {
    if (sameOrder(next, viewOrder)) return;
    setOrders((o) => (analysis ? { ...o, analysis: next } : { ...o, stats: next }));
    saveOrder(analysis, next);
  };
  const resetOrder = () => {
    // The button goes away with the change: the keyboard focus moves to the table's box, not the page.
    box.current?.focus({ preventScroll: true });
    reorder(defaultOrder(analysis));
  };
  const orderChanged = !sameOrder(viewOrder, defaultOrder(analysis));
  useHeaderDrag(box, !phone, (key, before) => reorder(moveColumn(viewOrder, key, before)));
  const movable = (key: ColumnKey) => !phone && key !== viewOrder[0] && viewOrder.includes(key);
  const shown = (c: Column) => isShown(c, analysis, sort.key, hidden);
  const stepKey = (key: ColumnKey) => (e: KeyboardEvent) => {
    if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    // Alt+← is the browser's Back.
    e.preventDefault();
    const onScreen = (k: ColumnKey) => columns.some((c) => c.key === k && shown(c));
    reorder(stepColumn(viewOrder, key, e.key === "ArrowLeft" ? -1 : 1, onScreen));
  };

  useEffect(() => {
    const asked = sortFromAddress(window.location.search);
    if (!asked) return;
    setSort(asked);
    setOrder(sortRows(rows, asked));
    // Read the screen now: this runs in the pass that takes over the built page, where usePhone is still false.
    tick(asked.key, isPhoneNow());
  }, [rows]);

  // A sort that lands on an unticked column ticks it, so the Columns menu and the table agree. The
  // update reads the latest choice, so it also holds for ?sort= read in the same pass as the choice.
  const tick = (key: ColumnKey, onPhone = phone) =>
    setHiddenSets((sets) => {
      const current = onPhone ? sets.phone : sets.desk;
      if (!current.has(key)) return sets;
      const next = new Set(current);
      next.delete(key);
      saveHidden([...next], onPhone);
      return onPhone ? { ...sets, phone: next } : { ...sets, desk: next };
    });
  const sortBy = (next: Sort) => {
    setSort(next);
    setOrder((current) => sortRows(current, next));
    tick(next.key);
  };

  // A sort picked from Sort by scrolls the table sideways, either way, to bring its column into view:
  // past the right edge, or hidden under the pinned Player column on the left.
  const reveal = useRef(false);
  useEffect(() => {
    if (!reveal.current) return;
    reveal.current = false;
    const scroller = box.current;
    // A sorted column the visitor has hidden (the first sort, after unticking Fantasy pts) has nothing to show.
    const th = scroller?.querySelector<HTMLTableCellElement>("#players-table th[aria-sort]:not([hidden])");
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

  // Hiding the sorted column puts the rows back in the first sort, without ticking Fantasy pts.
  const pickColumns = (next: ReadonlySet<ColumnKey>) => {
    const isFirst = sort.key === FIRST_SORT.key && sort.direction === FIRST_SORT.direction;
    if (next.has(sort.key) && !isFirst) {
      setSort(FIRST_SORT);
      setOrder((current) => sortRows(current, FIRST_SORT));
    }
    setHidden(() => next);
    saveHidden([...next], phone);
  };
  const toggleColumn = (key: ColumnKey) => {
    const next = new Set(hidden);
    if (!next.delete(key)) next.add(key);
    pickColumns(next);
  };
  const resetColumns = () => {
    pickColumns(new Set(defaultHidden(phone)));
    reorder(defaultOrder(false));
  };

  const pressAnalysis = () => {
    setAnalysis(dvp || !analysis);
    leaveDvp();
  };

  const columns = phone ? phoneColumns() : tableColumns(viewOrder);
  const pickable = columns.filter((c) => PICKABLE_KEYS.includes(c.key));
  // On a phone, position and club go under the name while either column is hidden.
  const sub = phone && !analysis && (hidden.has("pos") || hidden.has("club"));
  // A sorted column from the other view is shown as an extra one (see isShown).
  const sortedColumn = columns.find((c) => c.key === sort.key);
  const passing = order.filter((r) => passes(r, filters, followed));
  const followedInTable = rows.filter((r) => followed.has(r.code)).length;
  const capped = phone && !showAll && passing.length > PHONE_ROWS;
  const visibleRows = capped ? passing.slice(0, PHONE_ROWS) : passing;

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
        {!dvp && !analysis && <ColumnPicker columns={pickable} hidden={hidden} onToggle={toggleColumn} onReset={resetColumns} />}
        {!dvp && analysis && !phone && orderChanged && (
          <button type="button" className="linkbtn col-reset" onClick={resetOrder}>
            {t("players.resetOrder")}
          </button>
        )}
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
              <thead
                onPointerDownCapture={(e) => {
                  // A header cell focused by a click or a tap draws no focus ring; the keyboard keeps it.
                  const cell = (e.target as Element).closest<HTMLElement>("th[tabindex]");
                  if (cell) cell.dataset.pointer = "";
                }}
                onBlurCapture={(e) => {
                  if (e.target instanceof HTMLElement && e.target.matches("th")) delete e.target.dataset.pointer;
                }}
              >
                <tr>
                  {columns.map((c) => (
                    <th
                      key={c.key}
                      hidden={!shown(c)}
                      className={c.key === "club" ? "lcol" : undefined}
                      aria-sort={sort.key === c.key ? sort.direction : undefined}
                      onClick={() => press(c.key)}
                      data-col={c.key}
                      {...(movable(c.key) && {
                        "data-move": "",
                        "aria-keyshortcuts": "Alt+ArrowLeft Alt+ArrowRight",
                        // A header with no hover text has no focusable label of its own.
                        tabIndex: c.title === undefined ? 0 : undefined,
                        onKeyDown: stepKey(c.key),
                      })}
                    >
                      <Hint text={columnHelp(c)} sortable>
                        {phone && c.key === "cr" ? t("players.crShort") : c.label}
                      </Hint>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((r) => (
                  <tr key={r.code} data-code={r.code} className={r.status === "out" ? "out" : undefined}>
                    {columns.map((c) => (
                      <Cell
                        key={c.key}
                        column={c}
                        row={r}
                        zone={zone}
                        hidden={!shown(c)}
                        sorted={sort.key === c.key}
                        sub={sub}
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
