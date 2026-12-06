"use client";

import { useRef, useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import FormSquares from "@/components/FormSquares";
import { useScrollEdges } from "@/components/ScrollFade";
import StandingsFullTable from "@/components/StandingsFullTable";
import StandingsSchedule from "@/components/StandingsSchedule";
import { AwayIcon, HomeIcon } from "@/components/icons";
import { countText, pctText, zoneClass, type CardRow, type StandingsCardProps, type Venue } from "@/lib/standings";

const VENUES: { venue: Exclude<Venue, "all">; label: string; Icon: () => React.JSX.Element }[] = [
  { venue: "home", label: "Home games only", Icon: HomeIcon },
  { venue: "away", label: "Away games only", Icon: AwayIcon },
];

/** `zones`: colour the playoff and play-in places; only the full table has them (the league publishes no home or away places). */
function CompactTable({ rows, zones }: { rows: CardRow[]; zones: boolean }) {
  return (
    <div className="tw">
      <table className="dt plain compact" data-nosort="">
        <thead>
          <tr>
            <th>Team</th>
            <th>W</th>
            <th>L</th>
            <th>%</th>
            <th>Form</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.club} className={zones ? zoneClass(r.position) : undefined}>
              <td>
                <a className="who" href={r.team.href}>
                  <ClubCrest abbreviation={r.team.abbr} src={r.team.crest} />
                  <span className="tn">{r.team.name}</span>
                </a>
              </td>
              <td>{countText(r.wins)}</td>
              <td>{countText(r.losses)}</td>
              <td>
                <b>{pctText(r.pct)}</b>
              </td>
              <td>
                <FormSquares results={r.form} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The dashboard's "Standings" card: the season, home or away table, the Schedule tab with its
 * round picker, and the Full table pop-up. A collapsible section on a phone.
 */
export default function StandingsCard({ afterRound, tables, rounds, firstRound, summary }: StandingsCardProps) {
  const [venue, setVenue] = useState<Venue>("all");
  const [schedule, setSchedule] = useState(false);
  const [round, setRound] = useState(firstRound);
  const [fullOpen, setFullOpen] = useState(false);
  const table = useRef<HTMLDivElement>(null);
  useScrollEdges(table);

  const title = schedule ? (
    <span className="st-title">
      Schedule <span className="r">{round === null ? "–" : `R${round}`}</span>
    </span>
  ) : (
    <span className="st-title">
      Standings <span className="r">{venue === "all" ? "season" : venue}</span>
    </span>
  );

  const tools = (
    <div className="tools">
      {VENUES.map(({ venue: v, label, Icon }) => (
        <button
          key={v}
          className="icobtn"
          type="button"
          aria-pressed={venue === v}
          aria-label={label}
          title={label}
          hidden={schedule}
          onClick={() => setVenue(venue === v ? "all" : v)}
        >
          <Icon />
        </button>
      ))}
      <div className="seg" role="group" aria-label="Standings or schedule">
        <button type="button" aria-pressed={!schedule} onClick={() => setSchedule(false)}>
          Table
        </button>
        <button type="button" aria-pressed={schedule} onClick={() => setSchedule(true)}>
          Schedule
        </button>
      </div>
    </div>
  );

  return (
    <>
      <CollapsibleSection
        id="standings-card"
        starts="closed"
        summary={summary}
        title={title}
        titleClassName="ct"
        headClassName="ch tight"
        headExtra={tools}
        className="card s3 fillcard standings"
      >
        <div className="fill scroll st-table" hidden={schedule} ref={table}>
          <CompactTable rows={tables[venue]} zones={venue === "all"} />
        </div>
        <StandingsSchedule rounds={rounds} round={round} onRound={setRound} shown={schedule} />
        <div className="legend st-legend" style={schedule ? { visibility: "hidden" } : undefined}>
          Form <FormSquares results={["W", "L"]} />
          {venue === "all" && (
            <>
              <span>
                <i className="z1" />
                Playoffs (1–6)
              </span>
              <span>
                <i className="z2" />
                Play-in (7–10)
              </span>
            </>
          )}
        </div>
        <div className="cardfoot">
          <button className="backlink as-btn" type="button" onClick={() => setFullOpen(true)}>
            Full table
          </button>
        </div>
      </CollapsibleSection>
      <StandingsFullTable rows={tables.all} afterRound={afterRound} open={fullOpen} onClose={() => setFullOpen(false)} />
    </>
  );
}
