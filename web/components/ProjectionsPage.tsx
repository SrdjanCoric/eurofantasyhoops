"use client";

import { Fragment, useState, type ChangeEvent } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import { LockTag, MemberLock, NO_DATA, type Backdrop, type LockProps } from "@/components/LockedBlock";
import { SIGNED_OUT_VIEW, type MemberView } from "@/lib/member-state";
import PlayerPhoto from "@/components/PlayerPhoto";
import { usePhone } from "@/lib/fold";
import {
  DASH,
  HOW_SUMMARY,
  HOW_TEXT,
  HOW_TILES,
  HOW_TITLE,
  NO_MATCH,
  PICKS_LINE,
  POSITIONS,
  PRICE_CAPS,
  byName,
  type CaptainPick,
  type ProjectionRow,
  type ProjectionsPageProps,
  type RoundCell,
} from "@/lib/projections";

type Key = "player" | "pos" | "club" | "credits" | `r${number}` | "total" | "perCredit";
type Column = { key: Key; label: string };
type Sort = { key: Key; direction: "ascending" | "descending" } | null;
type Filters = { pos: string; club: string; price: string };

const NO_FILTERS: Filters = { pos: "", club: "", price: "" };
const TEXT_KEYS = new Set<Key>(["player", "pos", "club"]);

/** Desktop: Player, Pos, Club, Credits, the rounds, Total, Pts/credit. A phone: Player, the first round, Total, Credits, Pts/credit, the later rounds, Pos, Club. */
function columns(rounds: string[], phone: boolean): Column[] {
  const round = rounds.map((label, i) => ({ key: `r${i}` as Key, label }));
  const c = (key: Key, label: string) => ({ key, label });
  const [player, pos, club, credits, total, perCredit] = [
    c("player", "Player"),
    c("pos", "Pos"),
    c("club", "Club"),
    c("credits", "Credits"),
    c("total", "Total"),
    c("perCredit", "Pts/credit"),
  ];
  if (!phone) return [player, pos, club, credits, ...round, total, perCredit];
  return [player, ...round.slice(0, 1), total, credits, perCredit, ...round.slice(1), pos, club];
}

/** What a column sorts on; null sorts last in both directions. */
function sortValue(row: ProjectionRow, key: Key): number | string | null {
  switch (key) {
    case "player":
      return row.nameKey;
    case "pos":
      return row.position;
    case "club":
      return row.club.abbr;
    case "credits":
      return row.credits;
    case "total":
      return row.total;
    case "perCredit":
      return row.perCredit;
    default:
      return row.cells[Number(key.slice(1))]?.points ?? null;
  }
}

/** The rows in the sort's order; ties keep the base order, name A to Z. */
function sorted(rows: ProjectionRow[], sort: Sort): ProjectionRow[] {
  if (sort === null) return rows;
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return sign * (typeof x === "string" ? byName(x, String(y)) : x - (y as number));
  });
}

function nextSort(sort: Sort, key: Key): Sort {
  if (sort?.key === key) return { key, direction: sort.direction === "descending" ? "ascending" : "descending" };
  return { key, direction: TEXT_KEYS.has(key) ? "ascending" : "descending" };
}

const passes = (row: ProjectionRow, f: Filters) =>
  (!f.pos || row.position === f.pos) && (!f.club || row.club.code === f.club) && (!f.price || row.credits <= Number(f.price));

function Chip({ level }: { level: number }) {
  return <span className={`fdr f${level}`}>{level}</span>;
}

function RoundTd({ cell, first }: { cell: RoundCell; first: boolean }) {
  const parts = [
    cell.opponent && <span className="op">{cell.opponent.label}</span>,
    cell.kind === "number" && cell.opponent?.level != null && <Chip level={cell.opponent.level} />,
    cell.kind === "out" && <span className="pill st-out">Out</span>,
    cell.points === null ? <b className="none">{DASH}</b> : <b>{cell.points.toFixed(1)}</b>,
  ].filter(Boolean);
  return (
    <td className={first ? "hi" : undefined}>
      <span className="pj">
        {parts.map((part, i) => (
          <Fragment key={i}>
            {i > 0 && " "}
            {part}
          </Fragment>
        ))}
      </span>
    </td>
  );
}

function Cell({ row, column }: { row: ProjectionRow; column: Key }) {
  switch (column) {
    case "player":
      return (
        <td>
          <span className="who">
            <PlayerPhoto name={row.name} src={row.photo} />
            <a href={row.href}>{row.name}</a>
          </span>
        </td>
      );
    case "pos":
      return <td>{row.position ?? DASH}</td>;
    case "club":
      return (
        <td>
          <span className="who pj-club">
            <ClubCrest abbreviation={row.club.abbr} src={row.club.crest} size="sm" />
            {row.club.abbr}
          </span>
        </td>
      );
    case "credits":
      return <td>{row.credits.toFixed(1)}</td>;
    case "total":
      return <td>{row.total === null ? DASH : <b>{row.total.toFixed(1)}</b>}</td>;
    case "perCredit":
      return <td>{row.perCredit === null ? DASH : row.perCredit.toFixed(2)}</td>;
    default: {
      const i = Number(column.slice(1));
      return <RoundTd cell={row.cells[i]} first={i === 0} />;
    }
  }
}

function Pick({ pick, n }: { pick: CaptainPick; n: number }) {
  const hero = n === 1;
  return (
    <a className={hero ? "hero pick" : "card pick"} href={pick.href}>
      <div className="ch">
        <h2 className="ct">Captain pick {n}</h2>
        <span className="opp">
          {pick.opponent.label}
          {pick.opponent.level !== null && (
            <>
              {" "}
              <Chip level={pick.opponent.level} />
            </>
          )}
        </span>
      </div>
      <div className="body">
        <PlayerPhoto name={pick.name} src={pick.photo} size="sq" />
        <div className="who2">
          <div className={hero ? "nm" : "h2"}>{pick.name}</div>
          <div className={hero ? "sub" : "small muted"}>{pick.sub}</div>
        </div>
        <div className={hero ? "big" : "bignum"}>
          {pick.points} <small>expected</small>
        </div>
      </div>
      <p className="foot">{pick.line}</p>
    </a>
  );
}

function Picks({ picks }: { picks: NonNullable<ProjectionsPageProps["picks"]> }) {
  return (
    <div id="pj-picks">
      <div className="rowbar">
        <h2 className="h2">Top 5 captain picks for {picks.round}</h2>
        <span className="cs push">{PICKS_LINE}</span>
      </div>
      <div className="cpicks">
        {picks.cards.map((pick, i) => (
          <Pick key={pick.href} pick={pick} n={i + 1} />
        ))}
      </div>
    </div>
  );
}

function How() {
  return (
    <CollapsibleSection id="pj-how" starts="closed" summary={HOW_SUMMARY} title={HOW_TITLE} titleClassName="ct only-phone" className="card how">
      <p className="small">
        <b>{HOW_TITLE}.</b> <span className="muted">{HOW_TEXT}</span>
      </p>
      <div className="steps">
        {HOW_TILES.map(([b, span]) => (
          <div key={b} className="tile">
            <b>{b}</b>
            <span>{span}</span>
          </div>
        ))}
      </div>
    </CollapsibleSection>
  );
}

/** The table's own headings; the round columns carry numbers, so they are grey bars. */
const BACKDROP: Backdrop = { headings: ["Player", "Pos", "Club", "Credits", null, null, null, "Total", "Pts/credit"] };

/**
 * The /projections/ page: the heading and its lead `intro`, then the projections. Without `lock`
 * (accounts off) they are open to everyone and `data` is drawn in the built page. With `lock` they
 * draw their numbers only from `data` handed to them in the browser; without them `view` says what
 * stands for them.
 */
export default function ProjectionsPage({
  lock,
  intro,
  data,
  view = SIGNED_OUT_VIEW,
}: {
  lock?: LockProps;
  intro: string;
  data: ProjectionsPageProps | null;
  view?: MemberView;
}) {
  return (
    <>
      <div className="pagehead">
        <div className="eyebrow">Tools</div>
        <h1 className="h1">
          Expected points
          <LockTag lock={lock} />
        </h1>
        <p className="small muted">{intro}</p>
      </div>
      {data ? (
        <div className="access-open" data-access={lock?.access.level}>
          <ProjectionsBody {...data} />
        </div>
      ) : lock ? (
        <MemberLock {...lock} backdrop={BACKDROP} standalone view={view} />
      ) : (
        <p className="empty-line">{NO_DATA}</p>
      )}
    </>
  );
}

/**
 * The projections below the heading: the method card, the top five captain picks for the first
 * round, the filter bar and the expected fantasy points table. On a phone the captain picks come
 * before the method card, which folds, and the table's columns change order. Filters act on the
 * table only.
 */
function ProjectionsBody({ rounds, span, picks, rows, clubs }: ProjectionsPageProps) {
  const phone = usePhone();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<Sort>(rounds.length > 0 ? { key: "r0", direction: "descending" } : null);
  const cols = columns(rounds, phone);
  const shown = sorted(rows, sort).filter((r) => passes(r, filters));
  const set = (key: keyof Filters) => (e: ChangeEvent<HTMLSelectElement>) => setFilters({ ...filters, [key]: e.target.value });

  const how = <How key="how" />;
  const pickList = picks && <Picks key="picks" picks={picks} />;

  return (
    <>
      {phone ? [pickList, how] : [how, pickList]}

      <section className="card">
        <div className="filters">
          <select className="sel" id="proj-pos" aria-label="Position" value={filters.pos} onChange={set("pos")}>
            <option value="">All positions</option>
            {POSITIONS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <select className="sel" id="proj-club" aria-label="Club" value={filters.club} onChange={set("club")}>
            <option value="">All clubs</option>
            {clubs.map((c) => (
              <option key={c.code} value={c.code}>
                {c.abbr}
              </option>
            ))}
          </select>
          <select className="sel" id="proj-price" aria-label="Maximum price" value={filters.price} onChange={set("price")}>
            <option value="">Any price</option>
            {PRICE_CAPS.map((cap) => (
              <option key={cap} value={String(cap)}>
                Up to {cap} credits
              </option>
            ))}
          </select>
          <button className="btn sm ghost" id="proj-reset" type="button" onClick={() => setFilters(NO_FILTERS)}>
            Reset
          </button>
          <span className="cs" id="proj-count">
            {shown.length} of {rows.length} players
          </span>
        </div>
      </section>

      <section>
        <div className="rowbar" id="pj-table-head">
          <div>
            <div className="eyebrow">{span}</div>
            <h2 className="h1">Expected fantasy points</h2>
          </div>
          <div className="legend push">
            <span>Difficulty (1 easiest, 5 hardest)</span>
            <span className="form">
              {[1, 2, 3, 4, 5].map((n) => (
                <Chip key={n} level={n} />
              ))}
            </span>
          </div>
        </div>
        <div className="card flush">
          <div className="tw">
            <table className="dt sticky" id="proj-table">
              <thead>
                <tr>
                  {cols.map((c) => (
                    <th key={c.key} aria-sort={sort?.key === c.key ? sort.direction : undefined} onClick={() => setSort(nextSort(sort, c.key))}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={row.code}>
                    {cols.map((c) => (
                      <Cell key={c.key} row={row} column={c.key} />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {shown.length === 0 && (
          <p className="foot" id="proj-empty">
            {NO_MATCH}
          </p>
        )}
        <p className="foot">
          Each round shows the opponent (&quot;vs&quot; = home, &quot;at&quot; = away), how hard that opponent is, and the expected fantasy points.{" "}
          <b>Out</b> = ruled out of that round, so no number. A dash on its own = no return date yet, or no game. Total = the rounds with a number,
          added up. Pts/credit = average expected points per round, divided by his price. Click a column to sort.
        </p>
      </section>
    </>
  );
}
