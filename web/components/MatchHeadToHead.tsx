"use client";

import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import Hint from "@/components/Hint";
import type { HeadToHeadProps, MatchClub, MeetingRow, VsCard, VsRow } from "@/lib/match-page";
import { meetingDate, VS_FANTASY_NOTE } from "@/lib/match-page";
import { nextSort, type Sort } from "@/lib/player-career";
import ClubCrest from "./ClubCrest";
import { useTipoffZone } from "./TipoffTime";
import { numberText } from "@/lib/minus";

type VsKey = "name" | "games" | "pir" | "fpt";

/** `title`: the heading's hover (long-press on a phone) text, where it needs one. */
const COLUMNS: { key: VsKey; label: string; title?: string }[] = [
  { key: "name", label: "Player" },
  { key: "games", label: "GP", title: "Games played against this opponent" },
  { key: "pir", label: "PIR" },
  { key: "fpt", label: "Fantasy pts", title: "Fantasy points per game" },
];

const collator = new Intl.Collator("en", { sensitivity: "base" });

/** The rows in the sort's order; with no sort, and between ties, the export's order. */
function sorted(rows: VsRow[], sort: Sort<VsKey>): VsRow[] {
  if (sort === null) return rows;
  const sign = sort.direction === "ascending" ? 1 : -1;
  const { key } = sort;
  return [...rows].sort((a, b) => sign * (key === "name" ? collator.compare(a.name, b.name) : a[key] - b[key]));
}

function Side({ club, right = false }: { club: MatchClub; right?: boolean }) {
  return (
    <span className={right ? "side r" : "side"}>
      {!right && <ClubCrest abbreviation={club.abbr} src={club.crest} />}
      <span className="nm">{club.name}</span>
      {right && <ClubCrest abbreviation={club.abbr} src={club.crest} />}
    </span>
  );
}

function Meeting({ m, zone }: { m: MeetingRow; zone: string | undefined }) {
  const homeWon = m.homeScore > m.awayScore;
  const body = (
    <>
      <span className="side">
        <ClubCrest abbreviation={m.home.abbr} src={m.home.crest} />
        {m.home.abbr}
      </span>
      <span className="mid">
        <span className={homeWon ? "win" : undefined}>{m.homeScore}</span> : <span className={homeWon ? undefined : "win"}>{m.awayScore}</span>
        <small>{m.date === null ? m.context : `${meetingDate(m.date, zone)} · ${m.context}`}</small>
      </span>
      <span className="side r">
        {m.away.abbr}
        <ClubCrest abbreviation={m.away.abbr} src={m.away.crest} />
      </span>
    </>
  );
  return m.href === null ? (
    <div className="gm">{body}</div>
  ) : (
    <a className="gm" href={m.href}>
      {body}
    </a>
  );
}

function PlayersCard({ card }: { card: VsCard }) {
  const [sort, setSort] = useState<Sort<VsKey>>(null);
  return (
    <CollapsibleSection
      id={card.id}
      starts="closed"
      summary={card.summary}
      title={
        <>
          Players against this opponent <span className="r">{card.club.name}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      className="card"
    >
      {card.rows.length === 0 ? (
        <p className="empty-line">No player on this roster has faced this opponent in the loaded seasons.</p>
      ) : (
        <>
          <div className="tw">
            <table className="dt plain vs">
              <thead>
                <tr>
                  {COLUMNS.map((c) => (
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
                    <td>
                      <a className="who" href={r.href}>
                        {r.name}
                      </a>
                    </td>
                    <td>{r.games}</td>
                    <td>
                      <b>{numberText(r.pir, 1)}</b>
                    </td>
                    <td>{numberText(r.fpt, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note">{VS_FANTASY_NOTE}</p>
        </>
      )}
    </CollapsibleSection>
  );
}

/** The Head to head tab: the record, the last meetings and, stacked, each club's players against the other. */
export default function MatchHeadToHead({ span, record, summary, meetings, players }: HeadToHeadProps) {
  const zone = useTipoffZone();
  const last = meetings[0];
  return (
    <>
      <CollapsibleSection
        id="mt-h2h"
        starts="open"
        summary={summary}
        title="Head-to-head record"
        titleClassName="ct"
        headClassName="ch"
        headExtra={record !== null && <span className="cs">{span}</span>}
        className="card"
      >
        {record === null ? (
          <p className="empty-line">These clubs have not met in the loaded seasons.</p>
        ) : (
          <>
            <div className="h2h">
              <Side club={record.home} />
              <span className="big">
                {record.score}
                <small>{record.games}</small>
              </span>
              <Side club={record.away} right />
            </div>
            <div className="tiles">
              <div className="tile">
                <b>{record.margin}</b>
                <span>{record.marginLabel}</span>
              </div>
              <div className="tile">
                <b>{record.points}</b>
                <span>Average points</span>
              </div>
            </div>
          </>
        )}
      </CollapsibleSection>
      {last !== undefined && (
        <CollapsibleSection
          id="mt-meetings"
          starts="closed"
          summary={`Last: ${last.result}${last.date === null ? "" : `, ${meetingDate(last.date, zone)}`}`}
          title="Last meetings"
          titleClassName="ct"
          headClassName="ch"
          headExtra={<span className="cs">home team on the left · winner&apos;s score highlighted</span>}
          className="card"
        >
          <div className="list gap">
            {meetings.map((m) => (
              <Meeting key={m.id} m={m} zone={zone} />
            ))}
          </div>
        </CollapsibleSection>
      )}
      <PlayersCard card={players.home} />
      <PlayersCard card={players.away} />
    </>
  );
}
