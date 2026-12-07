"use client";

import { useRef, useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import Hint from "@/components/Hint";
import { LockTag, MemberLock, NO_DATA, type Backdrop, type LockProps } from "@/components/LockedBlock";
import { SIGNED_OUT_VIEW, type MemberView } from "@/lib/member-state";
import LineChart from "@/components/LineChart";
import PlayerPhoto from "@/components/PlayerPhoto";
import { useScrollEdges } from "@/components/ScrollFade";
import { usePhone } from "@/lib/fold";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { BREAK_EVEN_TITLE, DASH, change, oneDecimal, type Featured, type PriceList, type PricesPageProps, type TableRow } from "@/lib/prices";
import { numberText } from "@/lib/minus";
import { t } from "@/lib/text";

type Key = "player" | "credits" | "season" | "last" | "expected" | "last4" | "breakEven";
/** `title`: the heading's hover (long-press on a phone) text, where it needs one. */
type Column = { key: Key; label: string; title?: string };
type Sort = { key: Key; direction: "ascending" | "descending" };

const COLUMNS: Record<Key, Column> = {
  player: { key: "player", label: t("col.name") },
  credits: { key: "credits", label: t("prices.col.credits") },
  season: { key: "season", label: t("prices.col.season") },
  last: { key: "last", label: t("prices.col.last") },
  expected: { key: "expected", label: t("prices.col.expected") },
  last4: { key: "last4", label: t("prices.col.last4"), title: t("prices.col.last4Title") },
  breakEven: { key: "breakEven", label: t("prices.col.breakEven"), title: BREAK_EVEN_TITLE },
};
/** Expected next only while predictions are shown. */
const shownColumn = (key: Key) => SHOW_PREDICTIONS || key !== "expected";
const DESKTOP = (["player", "credits", "season", "last", "expected", "last4", "breakEven"] as Key[]).filter(shownColumn);
const PHONE = (["player", "credits", "expected", "breakEven", "last", "season", "last4"] as Key[]).filter(shownColumn);

/** What a column sorts on; null ("—") sorts last in both directions, and "Any" below every break-even. */
function sortValue(row: TableRow, key: Key): number | string | null {
  switch (key) {
    case "player":
      return row.nameKey;
    case "credits":
      return row.credits;
    case "season":
      return row.season;
    case "last":
      return row.last;
    case "expected":
      return row.expectedRaw;
    case "last4":
      return row.last4;
    case "breakEven":
      return row.breakEven.kind === "number" ? row.breakEven.value : row.breakEven.kind === "any" ? -Infinity : null;
  }
}

/** The rows in the sort's order; ties keep the base order, name A to Z. */
function sorted(rows: TableRow[], sort: Sort): TableRow[] {
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    if (typeof x === "string") return sign * (x < y ? -1 : x > y ? 1 : 0);
    return x === y ? 0 : sign * (x < (y as number) ? -1 : 1);
  });
}

function nextSort(sort: Sort, key: Key): Sort {
  if (sort.key === key) return { key, direction: sort.direction === "descending" ? "ascending" : "descending" };
  return { key, direction: key === "player" ? "ascending" : "descending" };
}

/** A past change in the table: bold green or red, or a muted "0.0". */
function Moved({ value }: { value: number | null }) {
  if (value === null) return <span className="flat">{DASH}</span>;
  const c = change(value);
  return <span className={c.tone === "flat" ? "flat" : `${c.tone}-t`}>{c.text}</span>;
}

/** An expected change: a green or red chip, or a muted "0.0". */
function Expected({ value }: { value: number }) {
  const c = change(value);
  return <span className={c.tone === "flat" ? "flat" : `delta ${c.tone}`}>{c.text}</span>;
}

function Cell({ row, column }: { row: TableRow; column: Key }) {
  switch (column) {
    case "player":
      return (
        <td>
          <span className="who">
            <PlayerPhoto name={row.name} src={row.photo} />
            <a href={row.href}>{row.name}</a> <span className="mt">{row.sub}</span>
            {row.left && <small className="left-club">{t("players.left")}</small>}
          </span>
        </td>
      );
    case "credits":
      return (
        <td>
          <b>{numberText(row.credits, 1)}</b>
        </td>
      );
    case "season":
      return (
        <td>
          <Moved value={row.season} />
        </td>
      );
    case "last":
      return (
        <td>
          <Moved value={row.last} />
        </td>
      );
    case "expected":
      return (
        <td className="hi">
          {row.expected === null ? (
            <span className="flat">{DASH}</span>
          ) : (
            <>
              {row.out && (
                <>
                  <span className="pill st-out">{t("injury.out")}</span>{" "}
                </>
              )}
              <Expected value={row.expected} />
            </>
          )}
        </td>
      );
    case "last4":
      return <td>{row.last4 === null ? <span className="flat">{DASH}</span> : oneDecimal(row.last4)}</td>;
    case "breakEven":
      return (
        <td>
          {row.breakEven.kind === "number" ? (
            numberText(row.breakEven.value, 1)
          ) : (
            <span className="flat">{row.breakEven.kind === "any" ? t("prices.any") : DASH}</span>
          )}
        </td>
      );
  }
}

function ListCard({ id, list }: { id: string; list: PriceList }) {
  return (
    <CollapsibleSection
      id={id}
      starts="open"
      summary={list.summary}
      title={
        <>
          {list.title} <span className="r">{list.after}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("prices.listHead")}</span>}
      className="card s6"
    >
      {list.rows.length === 0 ? (
        <p className="empty-line">{list.empty}</p>
      ) : (
        <div className="list">
          {list.rows.map((r) => (
            <a key={r.code} className="lr pr" href={r.href}>
              <PlayerPhoto name={r.name} src={r.photo} size="lg" />
              <div className="txt">
                <div>
                  {r.name} <span className="mt">{r.sub}</span>
                  {r.left && <small className="left-club">{t("players.left")}</small>}
                </div>
                <div className="why">{r.why}</div>
              </div>
              <div className="now">
                <b>{r.credits}</b>
                <span className={`delta ${r.change.tone === "flat" ? "zero" : r.change.tone}`}>{r.change.text}</span>
              </div>
            </a>
          ))}
        </div>
      )}
    </CollapsibleSection>
  );
}

function FeaturedCards({ featured }: { featured: Featured }) {
  return (
    <div className="grid">
      <CollapsibleSection
        id="pr-history"
        starts="closed"
        summary={featured.summary}
        title={
          <>
            {t("prices.history")}{" "}
            <span className="r">{t("prices.historyOf", { name: featured.name, span: featured.span })}</span>
          </>
        }
        titleClassName="ct"
        headClassName="ch"
        headExtra={<span className="cs">{t("prices.historyHead")}</span>}
        className="card s8"
      >
        <div className="fh">
          <PlayerPhoto name={featured.name} src={featured.photo} size="sq" />
          <div>
            <div className="h2">
              <a href={featured.href}>{featured.name}</a>
            </div>
            <div className="small muted">{featured.sub}</div>
          </div>
          <div className="bignum">
            {featured.credits}
            <small>{t("prices.creditsNow")}</small>
          </div>
        </div>
        {featured.chart && (
          <>
            <div className="chartbox">
              <LineChart {...featured.chart} />
            </div>
            <div className="legend chartlegend">
              {featured.legend.map((item) => (
                <span key={item.text}>
                  <i style={{ background: item.color }} />
                  {item.text}
                </span>
              ))}
            </div>
          </>
        )}
      </CollapsibleSection>
      <CollapsibleSection
        id="pr-numbers"
        starts="closed"
        summary={featured.numbersSummary}
        title={featured.numbersTitle}
        titleClassName="ct"
        headClassName="ch"
        className="card s4"
      >
        <div className="tiles">
          {featured.tiles.map((tile) => (
            <div key={tile.label || "wide"} className={tile.wide ? "tile wide" : "tile"}>
              <b className={tile.tone ?? undefined}>{tile.value}</b>
              <span>{tile.label}</span>
            </div>
          ))}
        </div>
      </CollapsibleSection>
    </div>
  );
}

/** The price table's own headings ("Last-4 average" carries a digit, so it is a grey bar). */
const BACKDROP: Backdrop = { headings: DESKTOP.map((k) => COLUMNS[k].label) };

/**
 * The /prices/ page: the heading and its `lead`, then the price radar. Without `lock` (accounts off)
 * it is open to everyone and `data` is drawn in the built page. With `lock` the radar draws its
 * numbers only from `data` handed to it in the browser; without them `view` says what stands for it.
 * `asOf` is the "Prices as of" line, from the public status.json, so it shows with or without `data`.
 */
export default function PricesPage({
  lock,
  lead,
  asOf,
  data,
  view = SIGNED_OUT_VIEW,
}: {
  lock?: LockProps;
  lead: string;
  asOf: string | null;
  data: PricesPageProps | null;
  view?: MemberView;
}) {
  return (
    <>
      <div className="pagehead">
        <div className="eyebrow">{t("page.tools")}</div>
        <h1 className="h1">
          {t("page.prices")}
          <LockTag lock={lock} />
        </h1>
        <p className="small muted lead">{lead}</p>
        {asOf && <p className="small muted asof">{asOf}</p>}
      </div>
      {data ? (
        <div className="access-open" data-access={lock?.access.level}>
          <PricesBody {...data} />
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
 * The price radar below the heading: the likely risers and fallers, the featured player's price history
 * and numbers, and the price table. Without an estimate one notice card replaces the lists and the
 * featured cards; while predictions are hidden there are no lists or featured cards, and the notice
 * shows only when the break-even cannot be worked out. On a phone the cards fold and the table's
 * columns change order.
 */
function PricesBody({ estimate, notice, rows, opensBy }: PricesPageProps) {
  const phone = usePhone();
  const [sort, setSort] = useState<Sort>({ key: opensBy, direction: "descending" });
  const cols = (phone ? PHONE : DESKTOP).map((k) => COLUMNS[k]);
  const shown = sorted(rows, sort);
  // The table scrolls inside its card, its header pinned and its bottom edge faded while rows hide below.
  const box = useRef<HTMLDivElement>(null);
  useScrollEdges(box);

  return (
    <>
      {estimate ? (
        <>
          <div className="grid">
            <ListCard id="pr-risers" list={estimate.risers} />
            <ListCard id="pr-fallers" list={estimate.fallers} />
          </div>
          {estimate.featured && <FeaturedCards featured={estimate.featured} />}
        </>
      ) : (
        notice !== null && (
          <section className="card" id="pr-notice">
            <p className="empty-line">{notice}</p>
          </section>
        )
      )}

      <section>
        <div className="rowbar" id="pr-table-head">
          <div>
            <div className="eyebrow">{t("prices.allMoves")}</div>
            <h2 className="h1">{t("prices.table")}</h2>
          </div>
          <span className="cs push">{t("prices.tableHead")}</span>
        </div>
        <div className="card flush">
          <div className="tw scroll prices-scroll" ref={box}>
            <table className="dt sticky" id="price-table">
              <thead>
                <tr>
                  {cols.map((c) => (
                    <th
                      key={c.key}
                      aria-sort={sort.key === c.key ? sort.direction : undefined}
                      onClick={() => setSort(nextSort(sort, c.key))}
                    >
                      <Hint text={c.title} sortable>
                        {c.label}
                      </Hint>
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
      </section>
    </>
  );
}
