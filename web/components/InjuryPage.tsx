"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import Hint from "@/components/Hint";
import InjuryFilterRow from "@/components/InjuryFilterRow";
import InjuryNote from "@/components/InjuryNote";
import NewsChanges from "@/components/NewsChanges";
import PlayerPhoto from "@/components/PlayerPhoto";
import SupportLine from "@/components/SupportLine";
import { nameKey } from "@/lib/all-players";
import { STATUSES } from "@/lib/injury-card";
import {
  NO_FILTERS,
  NO_MATCH,
  QUICK_VIEWS,
  nextSort,
  passes,
  sortLabel,
  sortRows,
  type InjuryFilters,
  type InjurySort,
} from "@/lib/injury-filters";
import {
  COLLAPSED_TITLE,
  COLUMNS,
  COLUMN_LABELS,
  COLUMN_TITLES,
  GROUPS_LINE,
  GROUPS_LINE_IN_PROGRESS,
  INTRO,
  LIST_RULE,
  MEANINGS,
  NOBODY_LISTED,
  PHONE_CAP,
  timeAgo,
  type InjuryClubGroup,
  type InjuryPageProps,
  type InjuryPageRow,
} from "@/lib/injury-page";
import { usePhone } from "@/lib/fold";
import { useLiveNews } from "@/lib/use-live-news";
import type { InjuryStatus } from "@/lib/site-data";
import { t, textParts } from "@/lib/text";
import TextParts from "@/components/TextParts";

const PILL = new Map(STATUSES.map((s) => [s.key, s]));

function Pill({ status }: { status: InjuryStatus }) {
  const pill = PILL.get(status)!;
  return <span className={`pill ${pill.style}`}>{pill.label}</span>;
}

/**
 * The card layout's label for a cell: the table headings are hidden there, so the label, and for
 * the return, misses and next game columns the explanation, sit on the cell.
 */
function CardLabel({ column }: { column: "Pos" | "Price" | "Return" | "Misses" | "Next game" | "PIR" }) {
  const explained = column === "Return" || column === "Misses" || column === "Next game";
  return (
    <span className="card-label only-narrow">
      {explained ? <Hint text={COLUMN_TITLES[column]}>{COLUMN_LABELS[column]}</Hint> : COLUMN_LABELS[column]}{" "}
    </span>
  );
}

function Row({ row }: { row: InjuryPageRow }) {
  return (
    <tr data-row="" data-code={row.code} data-club={row.clubAbbr} data-status={row.status}>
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
      <td>
        <CardLabel column="Pos" />
        {row.position}
      </td>
      <td>
        <CardLabel column="Price" />
        {row.price}
      </td>
      <td>
        <Pill status={row.status} />
      </td>
      <td className="nt">
        <InjuryNote sentences={row.note} />
        {row.source && (
          <>
            {" "}
            <a className="mt" href={row.source.href} target="_blank" rel="noopener" title={t("source.title", { host: row.source.host })}>
              {t("source.link")}
            </a>
          </>
        )}
      </td>
      <td>
        <CardLabel column="Return" />
        {row.back}
      </td>
      <td>
        <CardLabel column="Misses" />
        {row.misses}
      </td>
      <td>
        <CardLabel column="Next game" />
        {row.next ? (
          <span className="who">
            <a href={row.next.href}>{row.next.label}</a>
            {row.next.level !== null && <span className={`fdr f${row.next.level}`}>{row.next.level}</span>}
          </span>
        ) : (
          "—"
        )}
      </td>
      <td>
        <CardLabel column="PIR" />
        {row.pir}
      </td>
    </tr>
  );
}

/** One list's rows that pass the filters: in club groups, or one flat list while a column is sorted. */
type Arranged = { groups: { group: InjuryClubGroup; rows: InjuryPageRow[] }[]; flat: InjuryPageRow[] | null; total: number };

function arrange(groups: InjuryClubGroup[], filters: InjuryFilters, sort: InjurySort): Arranged {
  const passing = groups.map((group) => ({ group, rows: group.rows.filter((r) => passes(r, filters)) })).filter((g) => g.rows.length > 0);
  const rows = passing.flatMap((g) => g.rows);
  return { groups: passing, flat: sort === null ? null : sortRows(rows, sort), total: rows.length };
}

type TableProps = { id: string; list: Arranged; cap: number | null; sort: InjurySort; onSort: (col: number) => void };

/** A list's table; with `cap`, only the first `cap` players in the current order and their clubs' headings. */
function InjuryTable({ id, list, cap, sort, onSort }: TableProps) {
  let left = cap ?? Infinity;
  return (
    <div className="tw">
      <table className={sort ? "dt plain left inj sorted" : "dt plain left inj"} id={id}>
        <thead>
          <tr>
            {COLUMNS.map((c, i) => (
              <th key={c} aria-sort={sort?.col === i ? sort.dir : undefined} onClick={() => onSort(i)}>
                <Hint text={COLUMN_TITLES[c]} sortable>
                  {COLUMN_LABELS[c]}
                </Hint>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.flat
            ? list.flat.slice(0, left).map((r) => <Row key={r.code} row={r} />)
            : list.groups.map(({ group: g, rows }) => {
                const shown = rows.slice(0, Math.max(0, left));
                left -= shown.length;
                if (shown.length === 0) return null;
                return (
                  <Fragment key={g.code}>
                    <tr className="grp" data-club={g.abbr}>
                      <td colSpan={COLUMNS.length}>
                        <a className="who" href={g.href}>
                          <ClubCrest abbreviation={g.abbr} src={g.crest} />
                          {g.name}
                          <span className="n">{rows.length}</span>
                        </a>
                      </td>
                    </tr>
                    {shown.map((r) => (
                      <Row key={r.code} row={r} />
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

/** The club picker's clubs: every club with a row in either list, A to Z by short name, with its rows in both. */
function pickerClubs(main: InjuryClubGroup[], collapsed: InjuryClubGroup[]) {
  const clubs = new Map<string, { code: string; name: string; rows: number }>();
  for (const g of [...main, ...collapsed]) {
    const club = clubs.get(g.code) ?? { code: g.code, name: g.name, rows: 0 };
    club.rows += g.rows.length;
    clubs.set(g.code, club);
  }
  return [...clubs.values()].sort((a, b) => (nameKey(a.name) < nameKey(b.name) ? -1 : nameKey(a.name) > nameKey(b.name) ? 1 : 0));
}

/** "Updated … ago", worked out after load so a page built hours ago does not claim to be fresh. */
function useUpdated(iso: string | null): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => setText(iso === null ? null : timeAgo(iso, Date.now())), [iso]);
  return text;
}

/** "#changes" in the address picks the Changes tab, on load and when the address changes later. */
function useChangesTab(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => {
      if (location.hash === "#changes") setOn(true);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return [on, setOn];
}

/**
 * The /injuries/ page below its back link: the header band with the three counts, the main table,
 * the collapsed list of players left out of the squad with no injury reported, and the two
 * explanation cards, with the quick views, filter row and column sorting acting on both lists. On a
 * phone the intro and both cards fold, the tables become cards (the stylesheet), the filters sit
 * behind a "Filters" button, and the main list shows its first 20 passing players until "Show all"
 * is pressed. The "Current list · Changes" switch swaps the lists, quick views and filters for the
 * news.json changes; both tabs are in the built HTML, and the switch row is the #changes target.
 */
export default function InjuryPage({ main, collapsed, counts, updatedAt, statusesSummary, news, inProgress }: InjuryPageProps) {
  const outNext = inProgress ? t("injuries.outNextGame") : t("injuries.outNext");
  const phone = usePhone();
  const [all, setAll] = useState(false);
  const [filters, setFilters] = useState<InjuryFilters>(NO_FILTERS);
  const [sort, setSort] = useState<InjurySort>(null);
  const [extraOpen, setExtraOpen] = useState(false);
  const updated = useUpdated(updatedAt);
  const [changesTab, setChangesTab] = useChangesTab();
  const { shown: feed, now } = useLiveNews(news.feed);
  const clubs = useMemo(() => pickerClubs(main, collapsed), [main, collapsed]);
  const shownMain = arrange(main, filters, sort);
  const shownExtra = arrange(collapsed, filters, sort);
  const capped = phone && !all && shownMain.total > PHONE_CAP;
  const pressHeading = (col: number) => setSort(nextSort(sort, col));
  const opensExtra = shownMain.total === 0 && shownExtra.total > 0;
  useEffect(() => {
    if (opensExtra) setExtraOpen(true);
  }, [opensExtra]);

  return (
    <>
      <section className="card band">
        <div className="txt">
          <div className="eyebrow">{t("injuries.eyebrow")}</div>
          <h1 className="h1">{t("injury.title")}</h1>
          <CollapsibleSection
            as="div"
            id="inj-intro"
            starts="closed"
            className="intro"
            titleClassName="only-phone injsum"
            title={
              <TextParts parts={textParts(inProgress ? "injuries.summaryInProgress" : "injuries.summary", { listed: <b>{counts.listed}</b>, out: <b>{counts.out}</b>, questionable: <b>{counts.questionable}</b> })} />
            }
          >
            <p>{INTRO}</p>
            {updated && <p className="mt src">{t("injuries.updated", { ago: updated })}</p>}
          </CollapsibleSection>
        </div>
        <div className="nums">
          <div>
            <b>{counts.listed}</b>
            <span>{t("injuries.listed")}</span>
          </div>
          <div>
            <b>{counts.out}</b>
            <span>{outNext}</span>
          </div>
          <div>
            <b>{counts.questionable}</b>
            <span>{t("injuries.questionable")}</span>
          </div>
        </div>
        <p className="small muted inj-groups">{inProgress ? GROUPS_LINE_IN_PROGRESS : GROUPS_LINE}</p>
      </section>

      <div className="rowbar inj-tabs" id="changes">
        <div className="seg pillseg" role="tablist" aria-label={t("injuries.viewLabel")}>
          <button type="button" role="tab" aria-selected={!changesTab} aria-pressed={!changesTab} onClick={() => setChangesTab(false)}>
            {t("injuries.current")} <span className="tn">{counts.listed}</span>
          </button>
          <button type="button" role="tab" aria-selected={changesTab} aria-pressed={changesTab} onClick={() => setChangesTab(true)}>
            {t("injuries.changes")} <span className="tn">{feed.items.length}</span>
          </button>
        </div>
      </div>

      <div className="rowbar" hidden={changesTab}>
        <div className="seg pillseg" role="group" aria-label={t("injuries.quickView")} id="inj-view">
          {QUICK_VIEWS.map((v) => (
            <button key={v.value} type="button" aria-pressed={filters.view === v.value} onClick={() => setFilters({ ...filters, view: v.value })}>
              {v.label}
            </button>
          ))}
        </div>
        <span className="cs push">
          <TextParts parts={textParts("injuries.shown", { count: shownMain.total + shownExtra.total, shown: <b id="inj-count">{shownMain.total + shownExtra.total}</b> })} />
        </span>
      </div>

      <section className="card flush" hidden={changesTab}>
        <InjuryFilterRow filters={filters} onChange={setFilters} clubs={clubs} sort={sort} onSort={setSort} outNextLabel={outNext} />
        {sort && (
          <p className="sortnote" id="inj-sortnote">
            <span>
              <TextParts parts={textParts("injuries.sortedBy", { column: <b id="inj-sortcol">{sortLabel(sort)}</b> })} />
            </span>
            <button type="button" className="linkbtn" id="inj-group" onClick={() => setSort(null)}>
              {t("injuries.groupAgain")}
            </button>
          </p>
        )}
        {shownMain.total > 0 ? (
          <InjuryTable id="inj-table" list={shownMain} cap={capped ? PHONE_CAP : null} sort={sort} onSort={pressHeading} />
        ) : (
          <p className="foot inj-empty">{size(main) > 0 ? NO_MATCH : NOBODY_LISTED}</p>
        )}
        {capped && (
          <button className="morebtn" type="button" id="inj-more" onClick={() => setAll(true)}>
            {t("injuries.showAll", { count: shownMain.total })}
          </button>
        )}
      </section>

      {shownExtra.total > 0 && (
        <section className="card" hidden={changesTab}>
          <details className="extra" open={extraOpen} onToggle={(e) => setExtraOpen(e.currentTarget.open)}>
            <summary>
              {COLLAPSED_TITLE} <span className="cnt">{shownExtra.total}</span>
            </summary>
            <InjuryTable id="inj-extra-table" list={shownExtra} cap={null} sort={sort} onSort={pressHeading} />
          </details>
        </section>
      )}

      <NewsChanges feed={feed} lookups={news.lookups} now={now} hidden={!changesTab} />

      <SupportLine />

      <CollapsibleSection id="inj-statuses" starts="closed" summary={statusesSummary} title={t("injuries.meanings")} titleClassName="ct" headClassName="ch" className="card">
        <p className="small muted inj-rule">{LIST_RULE}</p>
        <div className="defs">
          {MEANINGS.map((m) => (
            <div key={m.key}>
              <Pill status={m.key} />
              {m.meaning}
            </div>
          ))}
        </div>
      </CollapsibleSection>
    </>
  );
}
