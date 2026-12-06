"use client";

import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import { oneDecimal, whole } from "@/lib/fixtures";
import { usePhone } from "@/lib/fold";
import type { BoxCounts, BoxRow, BoxScoreCard, MadeAttempted } from "@/lib/match-page";
import { nextSort, ordered, type Sort } from "@/lib/player-career";
import ClubCrest from "./ClubCrest";

type Key = "name" | "seconds" | "points" | "two" | "three" | "ft" | "rebounds" | "assists" | "steals" | "turnovers" | "blocks" | "pir" | "fpt";

const COLUMNS: { key: Key; label: string }[] = [
  { key: "name", label: "Player" },
  { key: "seconds", label: "Min" },
  { key: "points", label: "Pts" },
  { key: "two", label: "2P" },
  { key: "three", label: "3P" },
  { key: "ft", label: "FT" },
  { key: "rebounds", label: "Reb" },
  { key: "assists", label: "Ast" },
  { key: "steals", label: "Stl" },
  { key: "turnovers", label: "TO" },
  { key: "blocks", label: "Blk" },
  { key: "pir", label: "PIR" },
  { key: "fpt", label: "Fantasy pts" },
];
const PHONE_ORDER: Key[] = ["name", "fpt", "pir", "points", "seconds", "two", "three", "ft", "rebounds", "assists", "steals", "turnovers", "blocks"];

/** The export's order is by fantasy points, highest first, so the table opens marked as sorted by it. */
const FIRST: Sort<Key> = { key: "fpt", direction: "descending" };

const collator = new Intl.Collator("en", { sensitivity: "base" });

/** What a column sorts on: made–attempted by makes, then attempts. */
function sortValue(row: BoxRow, key: Key): number[] | string {
  switch (key) {
    case "name":
      return row.name;
    case "two":
    case "three":
    case "ft":
      return [row[key].made, row[key].attempted];
    default:
      return [row[key]];
  }
}

function compare(x: number[] | string, y: number[] | string): number {
  if (typeof x === "string" || typeof y === "string") return collator.compare(String(x), String(y));
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** The rows in the sort's order; ties keep the export's order. */
function sorted(rows: BoxRow[], sort: Sort<Key>): BoxRow[] {
  if (sort === null) return rows;
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => sign * compare(sortValue(a, sort.key), sortValue(b, sort.key)));
}

/** "24:36" from whole seconds. */
function minutesText(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

const shots = (s: MadeAttempted) => `${s.made}–${s.attempted}`;

/** A cell shared by player rows and the "Team" row. */
function countCell(counts: BoxCounts, key: Exclude<Key, "name" | "seconds" | "fpt">) {
  switch (key) {
    case "two":
    case "three":
    case "ft":
      return <td key={key}>{shots(counts[key])}</td>;
    case "pir":
      return (
        <td key={key}>
          <span className="pirchip">{whole(counts.pir)}</span>
        </td>
      );
    default:
      return <td key={key}>{counts[key]}</td>;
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
          <b>{oneDecimal(row.fpt)}</b>
        </td>
      );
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
                    {c.label}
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
        </div>
      )}
    </CollapsibleSection>
  );
}
