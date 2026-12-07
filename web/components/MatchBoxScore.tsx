"use client";

import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import Hint from "@/components/Hint";
import { oneDecimal, whole } from "@/lib/fixtures";
import { usePhone } from "@/lib/fold";
import type { BoxCounts, BoxRow, BoxScoreCard, MadeAttempted } from "@/lib/match-page";
import { nextSort, ordered, type Sort } from "@/lib/player-career";
import ClubCrest from "./ClubCrest";

type Key =
  | "name"
  | "seconds"
  | "points"
  | "two"
  | "three"
  | "ft"
  | "rebounds"
  | "off_rebounds"
  | "def_rebounds"
  | "assists"
  | "steals"
  | "turnovers"
  | "blocks"
  | "fouls"
  | "fouls_drawn"
  | "plusMinus"
  | "pir"
  | "fpt";

/** `title`: the heading's hover (long-press on a phone) text, where it needs one. */
const COLUMNS: { key: Key; label: string; title?: string }[] = [
  { key: "name", label: "Player" },
  { key: "seconds", label: "Min" },
  { key: "points", label: "Pts" },
  { key: "two", label: "2P" },
  { key: "three", label: "3P" },
  { key: "ft", label: "FT" },
  { key: "rebounds", label: "Reb" },
  { key: "off_rebounds", label: "OReb" },
  { key: "def_rebounds", label: "DReb" },
  { key: "assists", label: "Ast" },
  { key: "steals", label: "Stl" },
  { key: "turnovers", label: "TO" },
  { key: "blocks", label: "Blk" },
  { key: "fouls", label: "PF" },
  { key: "fouls_drawn", label: "FD" },
  { key: "plusMinus", label: "+/−" },
  { key: "pir", label: "PIR" },
  { key: "fpt", label: "Fantasy pts", title: "The fantasy game's own scores" },
];
const PHONE_ORDER: Key[] = [
  ...["name", "fpt", "pir", "points", "seconds", "two", "three", "ft", "rebounds", "off_rebounds", "def_rebounds"],
  ...["assists", "steals", "turnovers", "blocks", "fouls", "fouls_drawn", "plusMinus"],
] as Key[];

/** The export's order is by fantasy points, highest first, so the table opens marked as sorted by it. */
const FIRST: Sort<Key> = { key: "fpt", direction: "descending" };

const collator = new Intl.Collator("en", { sensitivity: "base" });

/** What a column sorts on: made–attempted by makes, then attempts; null for a missing number. */
function sortValue(row: BoxRow, key: Key): number[] | string | null {
  switch (key) {
    case "name":
      return row.name;
    case "two":
    case "three":
    case "ft":
      return [row[key].made, row[key].attempted];
    default: {
      const value = row[key];
      return value === null ? null : [value];
    }
  }
}

function compare(x: number[] | string, y: number[] | string): number {
  if (typeof x === "string" || typeof y === "string") return collator.compare(String(x), String(y));
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** The rows in the sort's order; a missing number goes last either way, and ties keep the export's order. */
function sorted(rows: BoxRow[], sort: Sort<Key>): BoxRow[] {
  if (sort === null) return rows;
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return sign * compare(x, y);
  });
}

/** "24:36" from whole seconds. */
function minutesText(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

const shots = (s: MadeAttempted) => `${s.made}–${s.attempted}`;

/** What a cell shows when the export has no number for it. */
const NONE = "–";

/** A cell shared by player rows and the "Team" row. */
function countCell(counts: BoxCounts, key: Exclude<Key, "name" | "seconds" | "fpt" | "plusMinus">) {
  switch (key) {
    case "two":
    case "three":
    case "ft":
      return <td key={key}>{shots(counts[key])}</td>;
    case "pir":
      return (
        <td key={key}>
          {counts.pir === null ? NONE : <span className="pirchip">{whole(counts.pir)}</span>}
        </td>
      );
    default:
      return <td key={key}>{counts[key] ?? NONE}</td>;
  }
}

function PlayerCell({ row, column }: { row: BoxRow; column: Key }) {
  switch (column) {
    case "name":
      return (
        <td>
          <span className="who">
            <a href={row.href}>{row.name}</a>
            {row.starter && (
              <>
                {" "}
                <small className="starter" title="Starter">
                  S
                </small>
              </>
            )}
          </span>
        </td>
      );
    case "seconds":
      return <td>{minutesText(row.seconds)}</td>;
    case "fpt":
      return (
        <td>
          <b>{row.fpt === null ? NONE : oneDecimal(row.fpt)}</b>
        </td>
      );
    case "plusMinus":
      return <td>{row.plusMinus === null ? NONE : row.plusMinus > 0 ? `+${row.plusMinus}` : whole(row.plusMinus)}</td>;
    default:
      return countCell(row, column);
  }
}

function TeamCell({ team, column }: { team: BoxCounts; column: Key }) {
  switch (column) {
    case "name":
      return <td>Team</td>;
    case "seconds":
    case "fpt":
      return <td />;
    // Five players on court at a time make a summed plus-minus meaningless.
    case "plusMinus":
      return <td>{NONE}</td>;
    default:
      return countCell(team, column);
  }
}

/** One club's box score, headed "<short name> box score": a sortable table with the "Team" row fixed last, or the not-arrived line. */
export default function MatchBoxScore({ card }: { card: BoxScoreCard }) {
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
          {`${card.club.name} box score`}
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      className={card.rows === null ? "card box" : "card flush box"}
    >
      {card.rows === null || card.team === null ? (
        <p className="small muted mt-note">The box score has not arrived yet.</p>
      ) : (
        <div className="tw">
          <table className="dt plain box">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key} aria-sort={sort?.key === c.key ? sort.direction : undefined} onClick={() => setSort(nextSort(sort, c.key, "name"))}>
                    <Hint text={c.title} sortable>
                      {c.label}
                    </Hint>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted(card.rows, sort).map((r) => (
                <tr key={r.code}>
                  {columns.map((c) => (
                    <PlayerCell key={c.key} row={r} column={c.key} />
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                {columns.map((c) => (
                  <TeamCell key={c.key} team={card.team!} column={c.key} />
                ))}
              </tr>
            </tfoot>
          </table>
          <p className="small muted mt-note">Team row: the league&apos;s team total.</p>
        </div>
      )}
    </CollapsibleSection>
  );
}
