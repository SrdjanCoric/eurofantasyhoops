"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import InjuryNote from "@/components/InjuryNote";
import { ChangeTags, FollowX } from "@/components/NewsParts";
import PlayerPhoto from "@/components/PlayerPhoto";
import { CET_ZONE, formatClock, formatDay } from "@/lib/fixtures";
import {
  CHANGES_KEY,
  FILTERS,
  NO_CHANGES,
  changeKind,
  changesText,
  dayGroups,
  filterCounts,
  passesFilter,
  shortAgo,
  type ChangeFilter,
  type DayGroup,
} from "@/lib/news-changes";
import { stripItem, type NewsFeed, type NewsLookups } from "@/lib/news-strip";
import type { NewsItem } from "@/lib/site-data";
import { sourceHref } from "@/lib/language";
import { t, textParts } from "@/lib/text";
import TextParts from "@/components/TextParts";

function Row({ item, lookups, now, today, hidden }: { item: NewsItem; lookups: NewsLookups; now: number | null; today: boolean; hidden: boolean }) {
  const shown = stripItem(item, lookups);
  const zone = now === null ? CET_ZONE : undefined;
  return (
    <li className={`cr k-${changeKind(item)}${item.big ? " big" : ""}`} data-id={item.id} hidden={hidden}>
      <div className="cr-time">
        <time dateTime={shown.seenAt} title={t("changes.when", { day: formatDay(shown.seenAt, zone), time: formatClock(shown.seenAt, zone) })}>
          {formatClock(shown.seenAt, zone)}
        </time>
        {now !== null && today && <span className="cr-rel">{shortAgo(shown.seenAt, now)}</span>}
      </div>
      <div className="cr-who">
        <PlayerPhoto name={shown.name} src={shown.photo} size="lg" />
        <div className="ni-id">
          {shown.href ? (
            <a className="ni-name" href={shown.href}>
              {shown.name}
            </a>
          ) : (
            <span className="ni-name">{shown.name}</span>
          )}
          <span className="ni-club">
            <ClubCrest abbreviation={shown.club.code} src={shown.club.crest} size="sm" />
            {shown.club.name ? t("changes.club", { code: shown.club.code, name: shown.club.name }) : shown.club.code}
          </span>
        </div>
      </div>
      <div className="cr-chg">
        <ChangeTags item={shown} />
      </div>
      <p className="cr-why">
        {shown.note && <InjuryNote sentences={shown.note} />}
        {shown.source && (
          <>
            {shown.note && " "}
            {shown.source.url ? (
              <a className="mt ni-src" href={sourceHref(shown.source.url)} target="_blank" rel="noopener" title={t("news.sourceTitle", { name: shown.source.name })}>
                {t("news.source")}
              </a>
            ) : (
              <span className="mt ni-src">{shown.source.name}</span>
            )}
          </>
        )}
      </p>
      <div className="cr-rd">{shown.round && <span className="ni-rd">{shown.round}</span>}</div>
    </li>
  );
}

const DAY_NAMES = { Today: t("changes.today"), Yesterday: t("changes.yesterday") };

function Day({ group, filter, lookups, now }: { group: DayGroup; filter: ChangeFilter; lookups: NewsLookups; now: number | null }) {
  const passing = group.items.filter((item) => passesFilter(item, filter)).length;
  const count = changesText(passing);
  return (
    <div className="chg-day" hidden={passing === 0}>
      <h3 className="chg-dh">
        <b>{group.name ? DAY_NAMES[group.name] : group.date}</b>
        <span>{group.name ? t("changes.dayCount", { day: group.date, count }) : count}</span>
      </h3>
      <ol className="chg-list">
        {group.items.map((item) => (
          <Row key={item.id} item={item} lookups={lookups} now={now} today={group.name === "Today"} hidden={!passesFilter(item, filter)} />
        ))}
      </ol>
    </div>
  );
}

/**
 * The injury report's Changes tab: every news.json item, newest first, in day groups (Central
 * European days in the built page, the visitor's own once loaded), with filter chips, the key and
 * the follow line. `feed` is what the page is showing, kept live by the page.
 */
export default function NewsChanges({ feed, lookups, now, hidden }: { feed: NewsFeed; lookups: NewsLookups; now: number | null; hidden: boolean }) {
  const [picked, setPicked] = useState<ChangeFilter>("all");
  const counts = filterCounts(feed.items);
  const filter = counts[picked] > 0 ? picked : "all";
  const groups = now === null ? dayGroups(feed.items, CET_ZONE) : dayGroups(feed.items, undefined, now);

  return (
    <section className="card flush chg" aria-label={t("changes.title")} hidden={hidden}>
      <div className="ch chg-hd">
        <h2 className="ct">
          <TextParts parts={textParts("changes.heading", { newest: <span className="r">{t("changes.newestFirst")}</span> })} />
        </h2>
      </div>
      {feed.items.length === 0 ? (
        <p className="foot chg-empty">{NO_CHANGES}</p>
      ) : (
        <>
          <div className="chg-filters">
            <div className="chips" role="group" aria-label={t("changes.show")}>
              {FILTERS.map((f) => (
                <button key={f.value} type="button" aria-pressed={filter === f.value} disabled={counts[f.value] === 0} onClick={() => setPicked(f.value)}>
                  {f.label} <span className="fc">{counts[f.value]}</span>
                </button>
              ))}
            </div>
          </div>
          {groups.map((group) => (
            <Day key={group.key} group={group} filter={filter} lookups={lookups} now={now} />
          ))}
        </>
      )}
      <div className="chg-foot">
        <p className="small muted">{CHANGES_KEY}</p>
        <FollowX />
      </div>
    </section>
  );
}
