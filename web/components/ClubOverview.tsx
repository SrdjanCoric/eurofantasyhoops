"use client";

import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import Hint from "@/components/Hint";
import { useTipoffZone } from "@/components/TipoffTime";
import type { ClubPageProps, UpcomingRow } from "@/lib/club-page";
import { CET_ZONE, centralEuropeanName, formatClock, formatDate } from "@/lib/fixtures";
import { SHOW_PREDICTIONS } from "@/lib/predictions";

const matchHref = (id: string) => `/match/${id}/`;

/** "10 Dec 19:00"; the date only when the hour is not confirmed; "TBC" with no date. */
function tipoff(row: UpcomingRow, zone: string | undefined): string {
  if (row.date === null) return "TBC";
  const day = formatDate(row.date, zone);
  return row.hourConfirmed ? `${day} ${formatClock(row.date, zone)}` : day;
}

function zoneLabel(rows: UpcomingRow[], zone: string | undefined): string {
  if (zone !== CET_ZONE) return "times in your time zone";
  const first = rows.find((r) => r.date !== null)?.date;
  return `times are ${first ? centralEuropeanName(first) : "CET"}`;
}

function upcomingSummary(rows: UpcomingRow[], zone: string | undefined): string {
  const next = rows[0];
  if (!next) return "No games left this season";
  const where = next.away ? `at ${next.opponent.name}` : `${next.opponent.name} at home`;
  return `Next: ${where}, ${tipoff(next, zone)}`;
}

function Upcoming({ rows }: { rows: UpcomingRow[] }) {
  const zone = useTipoffZone();
  return (
    <CollapsibleSection
      id="cl-upcoming"
      starts="open"
      summary={upcomingSummary(rows, zone)}
      title="Upcoming games"
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{zoneLabel(rows, zone)}</span>}
      className="card tall up"
    >
      {rows.length === 0 ? (
        <p className="empty-line">No games left this season.</p>
      ) : (
        <div className="list">
          {rows.map((r) => (
            <a className="lr" href={matchHref(r.id)} key={r.id}>
              <ClubCrest abbreviation={r.opponent.abbreviation} src={r.opponent.crest} size="md" />
              <span className="who2">
                <span className="nm">{r.away ? `@ ${r.opponent.name}` : r.opponent.name}</span>
                <span className="mt">{r.arena === null ? `R${r.round}` : `R${r.round} · ${r.arena}`}</span>
              </span>
              <span className="val">{tipoff(r, zone)}</span>
              {SHOW_PREDICTIONS && r.level !== null && <span className={`fdr f${r.level}`}>{r.level}</span>}
            </a>
          ))}
        </div>
      )}
      {SHOW_PREDICTIONS && (
        <div className="legend cl-legend">
          Difficulty
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={`fdr round f${n}`}>
              {n}
            </span>
          ))}
          <span>1 easiest · 5 hardest</span>
        </div>
      )}
    </CollapsibleSection>
  );
}

function Form({ bars, summary }: ClubPageProps["form"]) {
  return (
    <CollapsibleSection
      id="cl-form"
      starts="closed"
      summary={summary}
      title={
        <>
          Form <span className="r">last 10</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      className="card"
    >
      {bars.length === 0 ? (
        <p className="empty-line">No games played yet.</p>
      ) : (
        <div className="fbars">
          {bars.map((b) => (
            <a key={b.id} className={b.win ? "fb w" : "fb"} href={matchHref(b.id)} title={b.title}>
              <span>
                {b.own}
                <br />
                {b.theirs}
              </span>
              <i />
              <span className="rd">{`${b.away ? "@" : ""}R${b.round}`}</span>
              <ClubCrest abbreviation={b.opponent.abbreviation} src={b.opponent.crest} size="sm" />
            </a>
          ))}
        </div>
      )}
      <div className="legend cl-legend">
        <span>
          <i className="win" />
          Win
        </span>
        <span>
          <i className="loss" />
          Loss
        </span>
        <span>@ = away</span>
      </div>
    </CollapsibleSection>
  );
}

function Leaders({ rows, summary, minimum }: ClubPageProps["leaders"]) {
  return (
    <CollapsibleSection
      id="cl-leaders"
      starts="closed"
      summary={summary}
      title="Club leaders"
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{minimum}</span>}
      className="card"
    >
      <div className="list gap leaders">
        {rows.map((r) => {
          if (r.players.length === 0) {
            return (
              <div className="lr sunk" key={r.label}>
                <span className="nm">
                  <span className="k">{r.label}</span> · {r.value}
                </span>
              </div>
            );
          }
          const value = (
            <span className="val">
              <span className="pirchip">{r.value}</span>
            </span>
          );
          if (r.players.length === 1) {
            const [player] = r.players;
            return (
              <a className="lr sunk" href={player.href} key={r.label}>
                <span className="nm">
                  <span className="k">{r.label}</span> · {player.name}
                </span>
                {value}
              </a>
            );
          }
          // Players exactly level all lead: one row, each name its own link.
          return (
            <div className="lr sunk" key={r.label}>
              <span className="nm">
                <span className="k">{r.label}</span> ·{" "}
                {r.players.map((p, i) => (
                  <span key={p.href}>
                    {i > 0 && " / "}
                    <a href={p.href}>{p.name}</a>
                  </span>
                ))}
              </span>
              {value}
            </div>
          );
        })}
      </div>
    </CollapsibleSection>
  );
}

function Ratings({ tiles, summary }: ClubPageProps["ratings"]) {
  return (
    <CollapsibleSection
      id="cl-ratings"
      starts="closed"
      summary={summary}
      title="Team ratings"
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">rank in the league</span>}
      className="card wide"
    >
      <div className="tiles c4">
        {tiles.map((t) => (
          <div className="tile" key={t.label}>
            <b className="acc">{t.value}</b>
            <span>
              <Hint text={t.title}>{t.label}</Hint>
            </span>
          </div>
        ))}
      </div>
      <p className="foot">
        Offence and defence are points per game with overtime included. Pace is the number of possessions per game, calculated from the
        official team totals of the box scores.
      </p>
    </CollapsibleSection>
  );
}

function TeamPir({ tiles, summary }: ClubPageProps["teamPir"]) {
  return (
    <CollapsibleSection
      id="cl-pir"
      starts="closed"
      summary={summary}
      title={
        <>
          Team PIR <span className="r">per game</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">rank among the clubs</span>}
      className="card full"
    >
      <div className="tiles c5">
        {tiles.map((t) => (
          <div className="tile" key={t.label}>
            <b className="acc">{t.value}</b>
            <span>{t.label}</span>
          </div>
        ))}
      </div>
      <p className="foot">
        PIR its players make, PIR all its opponents make, and PIR opposing guards, forwards and centers make, per game played. Rank 1 is the
        highest: for what it allows, the weakest defence.
      </p>
    </CollapsibleSection>
  );
}

/** The Overview tab's grid: Upcoming games tall on the left, Form and Club leaders beside it, Team ratings under those two, Team PIR full width below. */
export default function ClubOverview({
  upcoming,
  form,
  leaders,
  ratings,
  teamPir,
}: Pick<ClubPageProps, "upcoming" | "form" | "leaders" | "ratings" | "teamPir">) {
  return (
    <div className="ovgrid">
      <Upcoming rows={upcoming} />
      <Form {...form} />
      <Leaders {...leaders} />
      <Ratings {...ratings} />
      <TeamPir {...teamPir} />
    </div>
  );
}
