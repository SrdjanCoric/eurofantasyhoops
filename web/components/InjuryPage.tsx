"use client";

import { Fragment, useEffect, useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPhoto from "@/components/PlayerPhoto";
import { STATUSES } from "@/lib/injury-card";
import {
  ABOUT,
  COLLAPSED_TITLE,
  COLUMNS,
  FOOTNOTE,
  INTRO,
  MEANINGS,
  NOBODY_LISTED,
  PHONE_CAP,
  SOURCES_LINE,
  timeAgo,
  type InjuryClubGroup,
  type InjuryPageProps,
  type InjuryPageRow,
} from "@/lib/injury-page";
import { usePhone } from "@/lib/fold";
import type { InjuryStatus } from "@/lib/site-data";

const PILL = new Map(STATUSES.map((s) => [s.key, s]));

function Pill({ status }: { status: InjuryStatus }) {
  const pill = PILL.get(status)!;
  return <span className={`pill ${pill.style}`}>{pill.label}</span>;
}

function Row({ row, club }: { row: InjuryPageRow; club: string }) {
  return (
    <tr data-row="" data-code={row.code} data-club={club} data-status={row.status}>
      <td>
        <span className="who">
          <PlayerPhoto name={row.name} src={row.photo} />
          <span>
            <a href={row.href}>{row.name}</a>
            <small>{row.clubName}</small>
          </span>
        </span>
      </td>
      <td>
        <a className="who" href={row.clubHref}>
          <ClubCrest abbreviation={row.clubAbbr} src={row.crest} size="sm" />
          {row.clubAbbr}
        </a>
      </td>
      <td>{row.position}</td>
      <td>{row.price}</td>
      <td>
        <Pill status={row.status} />
      </td>
      <td className="nt">
        {row.note}
        {row.source && (
          <>
            {" "}
            <a className="mt" href={row.source.href} target="_blank" rel="noopener" title={`Source: ${row.source.host} (opens in a new tab)`}>
              source
            </a>
          </>
        )}
      </td>
      <td>{row.back}</td>
      <td>{row.misses}</td>
      <td>
        {row.next ? (
          <span className="who">
            <a href={row.next.href}>{row.next.label}</a>
            {row.next.level !== null && <span className={`fdr f${row.next.level}`}>{row.next.level}</span>}
          </span>
        ) : (
          "—"
        )}
      </td>
      <td>{row.pir}</td>
    </tr>
  );
}

/** A table of club groups; with `cap`, only the first `cap` players in page order and their clubs' headings. */
function InjuryTable({ id, groups, cap }: { id: string; groups: InjuryClubGroup[]; cap: number | null }) {
  let left = cap ?? Infinity;
  return (
    <div className="tw">
      <table className="dt plain left inj" id={id}>
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const shown = g.rows.slice(0, Math.max(0, left));
            left -= shown.length;
            if (shown.length === 0) return null;
            return (
              <Fragment key={g.code}>
                <tr className="grp" data-club={g.abbr}>
                  <td colSpan={COLUMNS.length}>
                    <a className="who" href={g.href}>
                      <ClubCrest abbreviation={g.abbr} src={g.crest} />
                      {g.name}
                      <span className="n">{g.rows.length}</span>
                    </a>
                  </td>
                </tr>
                {shown.map((r) => (
                  <Row key={r.code} row={r} club={g.abbr} />
                ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const size = (groups: InjuryClubGroup[]) => groups.reduce((n, g) => n + g.rows.length, 0);

/** "Updated … ago", worked out after load so a page built hours ago does not claim to be fresh. */
function useUpdated(iso: string | null): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => setText(iso === null ? null : timeAgo(iso, Date.now())), [iso]);
  return text;
}

/**
 * The /injuries/ page below its back link: the header band with the three counts, the main table,
 * the collapsed list of players left out of the squad with no injury reported, and the two
 * explanation cards. On a phone the intro and both cards fold, the tables become cards (the
 * stylesheet), and the main list shows its first 20 players until "Show all" is pressed.
 */
export default function InjuryPage({ main, collapsed, counts, updatedAt, statusesSummary, aboutSummary }: InjuryPageProps) {
  const phone = usePhone();
  const [all, setAll] = useState(false);
  const updated = useUpdated(updatedAt);
  const mainSize = size(main);
  const capped = phone && !all && mainSize > PHONE_CAP;

  return (
    <>
      <section className="card band">
        <div className="txt">
          <div className="eyebrow">EuroLeague · Availability</div>
          <h1 className="h1">Injury report</h1>
          <CollapsibleSection
            as="div"
            id="inj-intro"
            starts="closed"
            className="intro"
            titleClassName="only-phone injsum"
            title={
              <>
                <b>{counts.listed}</b> listed · <b>{counts.out}</b> out · <b>{counts.questionable}</b> questionable
              </>
            }
          >
            <p>{INTRO}</p>
            <p className="mt src">
              {SOURCES_LINE}
              {updated && ` Updated ${updated}.`}
            </p>
          </CollapsibleSection>
        </div>
        <div className="nums">
          <div>
            <b>{counts.listed}</b>
            <span>Listed</span>
          </div>
          <div>
            <b>{counts.out}</b>
            <span>Out next round</span>
          </div>
          <div>
            <b>{counts.questionable}</b>
            <span>Questionable</span>
          </div>
        </div>
      </section>

      <section className="card flush">
        {mainSize > 0 ? <InjuryTable id="inj-table" groups={main} cap={capped ? PHONE_CAP : null} /> : <p className="foot inj-empty">{NOBODY_LISTED}</p>}
        {capped && (
          <button className="morebtn" type="button" id="inj-more" onClick={() => setAll(true)}>
            Show all {mainSize} players
          </button>
        )}
        <p className="foot inj-foot">{FOOTNOTE}</p>
      </section>

      {collapsed.length > 0 && (
        <section className="card">
          <details className="extra">
            <summary>
              {COLLAPSED_TITLE} <span className="cnt">{size(collapsed)}</span>
            </summary>
            <InjuryTable id="inj-extra-table" groups={collapsed} cap={null} />
          </details>
        </section>
      )}

      <CollapsibleSection id="inj-statuses" starts="closed" summary={statusesSummary} title="What each status means" titleClassName="ct" headClassName="ch" className="card">
        <div className="defs">
          {MEANINGS.map((m) => (
            <div key={m.key}>
              <Pill status={m.key} />
              {m.meaning}
            </div>
          ))}
        </div>
      </CollapsibleSection>
      <CollapsibleSection id="inj-about" starts="closed" summary={aboutSummary} title="About this report" titleClassName="ct" headClassName="ch" className="card">
        <p className="small muted inj-about">{ABOUT}</p>
      </CollapsibleSection>
    </>
  );
}
