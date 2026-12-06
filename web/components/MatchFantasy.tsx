"use client";

import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import { oneDecimal } from "@/lib/fixtures";
import { usePhone } from "@/lib/fold";
import { type CoachLine, DASH, type FantasyCard, type FantasyRow } from "@/lib/match-page";
import { nextSort, ordered, type Sort } from "@/lib/player-career";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import ClubCrest from "./ClubCrest";
import { MINUS } from "@/lib/minus";

type Key = "name" | "position" | "price" | "last5" | "season" | "difficulty" | "dvp";

/** Player difficulty only while predictions are shown. */
const shown = (key: Key) => SHOW_PREDICTIONS || key !== "difficulty";
const COLUMNS: { key: Key; label: string }[] = [
  { key: "name" as const, label: "Player" },
  { key: "position" as const, label: "Pos" },
  { key: "price" as const, label: "Price" },
  { key: "last5" as const, label: "Fantasy pts last 5" },
  { key: "season" as const, label: "Fantasy pts season" },
  { key: "difficulty" as const, label: "Player difficulty" },
  { key: "dvp" as const, label: "Defence vs position" },
].filter((c) => shown(c.key));
const PHONE_ORDER: Key[] = (["name", "price", "last5", "season", "difficulty", "dvp", "position"] as Key[]).filter(shown);

/** The export's order is fantasy points over the last 5, highest first, so the table opens marked as sorted by it. */
const FIRST: Sort<Key> = { key: "last5", direction: "descending" };

const collator = new Intl.Collator("en", { sensitivity: "base" });

/** What a column sorts on; null is a dash, which sorts last both ways. */
function sortValue(row: FantasyRow, key: Key): number[] | string | null {
  switch (key) {
    case "name":
      return row.name;
    case "position":
      return row.position;
    case "difficulty":
      return row.difficulty && [row.difficulty.level, row.difficulty.pct];
    case "dvp":
      return row.dvp && [row.dvp.value];
    default:
      return row[key] === null ? null : [row[key]];
  }
}

function compare(x: number[] | string, y: number[] | string): number {
  if (typeof x === "string" || typeof y === "string") return collator.compare(String(x), String(y));
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** The rows in the sort's order; ties keep the export's order. */
function sorted(rows: FantasyRow[], sort: Sort<Key>): FantasyRow[] {
  if (sort === null) return rows;
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return sign * compare(x, y);
  });
}

const decimal = (n: number | null) => (n === null ? DASH : oneDecimal(n));

/** "+14%", "0%", "−4%" with the up, muted or down colour. */
function Pct({ pct }: { pct: number }) {
  const [shown, style] = pct > 0 ? [`+${pct}%`, "up-t"] : pct < 0 ? [`${MINUS}${-pct}%`, "dn-t"] : ["0%", "muted"];
  return <span className={`pct ${style}`}>{shown}</span>;
}

function Cell({ row, column }: { row: FantasyRow; column: Key }) {
  switch (column) {
    case "name":
      return (
        <td>
          <span className="who">
            <a href={row.href}>{row.name}</a>
            {row.pill && (
              <>
                {" "}
                <span className={`pill soft ${row.pill.style}`} title={row.pill.hint ?? undefined}>
                  {row.pill.label}
                </span>
              </>
            )}
          </span>
        </td>
      );
    case "position":
      return <td>{row.position ?? DASH}</td>;
    case "price":
      return <td>{decimal(row.price)}</td>;
    case "last5":
      return <td>{row.last5 === null ? DASH : <b>{decimal(row.last5)}</b>}</td>;
    case "season":
      return <td>{decimal(row.season)}</td>;
    case "difficulty":
      return (
        <td>
          {row.difficulty === null ? (
            DASH
          ) : (
            <>
              <span className={`fdr round f${row.difficulty.level}`}>{row.difficulty.level}</span> <Pct pct={row.difficulty.pct} />
            </>
          )}
        </td>
      );
    case "dvp":
      return (
        <td className="dvp">
          {row.dvp === null ? (
            DASH
          ) : (
            <>
              <b>{decimal(row.dvp.value)}</b>{" "}
              <small>
                #{row.dvp.rank} of {row.dvp.of}
              </small>
            </>
          )}
        </td>
      );
  }
}

/** "Coach", the name, credits, fantasy points per game, then win chance and margin when known; "Coach –" with no name. */
function Coach({ coach }: { coach: CoachLine }) {
  if (coach === null) {
    return (
      <div className="coach">
        <span>Coach</span> <span>{DASH}</span>
      </div>
    );
  }
  const value = (shown: string | null) => (shown === null ? DASH : <b>{shown}</b>);
  return (
    <div className="coach">
      <span>Coach</span> <b>{coach.name}</b> <span>{value(coach.credits)} cr</span> <span>{value(coach.points)} fantasy points per game</span>
      {coach.winChance !== null && (
        <>
          {" "}
          <span>
            <b>{coach.winChance}</b> win chance
          </span>
        </>
      )}
      {coach.margin !== null && (
        <>
          {" "}
          <span>
            <b>{coach.margin}</b> expected margin
          </span>
        </>
      )}
    </div>
  );
}

function Card({ card }: { card: FantasyCard }) {
  const [sort, setSort] = useState<Sort<Key>>(FIRST);
  const columns = ordered(COLUMNS, PHONE_ORDER, usePhone());
  return (
    <CollapsibleSection
      id={card.id}
      starts={card.starts}
      summary={card.summary}
      title={
        <>
          <ClubCrest abbreviation={card.club.abbr} src={card.club.crest} />
          {card.club.name}
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      className="card flush fan"
    >
      <div className="tw">
        <table className="dt plain fan">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} aria-sort={sort?.key === c.key ? sort.direction : undefined} onClick={() => setSort(nextSort(sort, c.key, "name"))}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted(card.rows, sort).map((r) => (
              <tr key={r.code}>
                {columns.map((c) => (
                  <Cell key={c.key} row={r} column={c.key} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Coach coach={card.coach} />
    </CollapsibleSection>
  );
}

/** The Fantasy tab: one table per club, the home club first, then the footnote. */
export default function MatchFantasy({ home, away }: { home: FantasyCard; away: FantasyCard }) {
  return (
    <>
      <Card card={home} />
      <Card card={away} />
      {SHOW_PREDICTIONS ? (
        <p className="foot">
          Fantasy pts = fantasy points per game. Player difficulty: how hard this game is for him, from how many fantasy points the opponent gives up compared
          with an average opponent (1 is easiest); the % is the expected gap to his average. Defence vs position: fantasy points the opponent allows to
          that position (#1 is the weakest defence).
        </p>
      ) : (
        <p className="foot">
          Fantasy pts = fantasy points per game. Defence vs position: fantasy points the opponent allows to that position (#1 is the weakest defence).
        </p>
      )}
    </>
  );
}
