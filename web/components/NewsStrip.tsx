"use client";

import ArrowText from "@/components/ArrowText";
import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import InjuryNote from "@/components/InjuryNote";
import { ChangeTags, FollowX } from "@/components/NewsParts";
import PlayerPhoto from "@/components/PlayerPhoto";
import { CET_ZONE, formatClock, formatDay } from "@/lib/fixtures";
import { timeAgo } from "@/lib/injury-page";
import { CHANGES_HREF, STRIP_MAX, changesCount, recentItems, stripItem, type NewsFeed, type NewsLookups, type StripItem } from "@/lib/news-strip";
import { sentenceMomentText } from "@/lib/format-language";
import { SITE_LANG, sourceHref } from "@/lib/language";
import { t, textParts } from "@/lib/text";
import { useLiveNews } from "@/lib/use-live-news";
import TextParts from "@/components/TextParts";

const exact = (iso: string, zone?: string) => `${formatDay(iso, zone)} ${formatClock(iso, zone)}`;

/**
 * A time the strip shows: the day and time in Central European time in the built page; once loaded,
 * how long ago ("2 hours ago") with the exact time in the visitor's zone on hover (long-press).
 */
function NewsTime({ iso, now, className, inSentence = false }: { iso: string; now: number | null; className?: string; inSentence?: boolean }) {
  if (now === null) {
    return (
      <time className={className} dateTime={iso}>
        {inSentence ? sentenceMomentText(iso, false, SITE_LANG, CET_ZONE) : exact(iso, CET_ZONE)}
      </time>
    );
  }
  return (
    <time className={className} dateTime={iso} title={exact(iso)}>
      {timeAgo(iso, now)}
    </time>
  );
}

function Item({ item, now }: { item: StripItem; now: number | null }) {
  const tone = item.tone ? ` big k-${item.tone}` : "";
  return (
    <li className={`ni${tone}`} data-id={item.id}>
      <div className="ni-top">
        <NewsTime className="ni-time" iso={item.seenAt} now={now} />
        {item.round && <span className="ni-rd">{item.round}</span>}
      </div>
      <div className="ni-who">
        <PlayerPhoto name={item.name} src={item.photo} size="lg" />
        <div className="ni-id">
          {item.href ? (
            <a className="ni-name" href={item.href}>
              {item.name}
            </a>
          ) : (
            <span className="ni-name">{item.name}</span>
          )}
          <span className="ni-club">
            <ClubCrest abbreviation={item.club.code} src={item.club.crest} size="sm" />
            {item.club.code}
          </span>
        </div>
      </div>
      <ChangeTags item={item} />
      <p className="ni-why">
        {item.note && (
          <>
            <span className="ni-note">
              <InjuryNote sentences={item.note} />
            </span>{" "}
          </>
        )}
        {item.source &&
          (item.source.url ? (
            <a className="mt ni-src" href={sourceHref(item.source.url)} target="_blank" rel="noopener" title={t("news.sourceTitle", { name: item.source.name })}>
              {t("news.source")}
            </a>
          ) : (
            <span className="mt ni-src">{item.source.name}</span>
          ))}
      </p>
    </li>
  );
}

const allChanges = (
  <a className="backlink" href={CHANGES_HREF}>
    <ArrowText text={t("news.allChanges")} />
  </a>
);

/**
 * The dashboard's "Latest news" strip. The built page shows the items of the 48 hours before the
 * build; once loaded, the window follows the visitor's clock, and a newer /data/news.json (a news
 * refresh between full builds) redraws it. On a phone it folds to one line.
 */
export default function NewsStrip({ feed, builtAt, lookups }: { feed: NewsFeed; builtAt: number; lookups: NewsLookups }) {
  const { shown, now } = useLiveNews(feed);
  const [open, setOpen] = useState(false);

  const items = recentItems(shown.items, now ?? builtAt).map((item) => stripItem(item, lookups));
  const heading = (
    <h2 className="ct">
      <span className={items.length ? "live" : "live off"} />
      {`${t("news.label")} `}
      <span className="r">{t("news.window")}</span>
    </h2>
  );

  if (items.length === 0) {
    return (
      <section className="card news is-empty" aria-label={t("news.label")}>
        <div className="ch news-hd">
          {heading}
          {allChanges}
        </div>
        <div className="news-empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M8 12.5l2.6 2.6L16 9.8" />
          </svg>
          <p>
            <b>{t("news.none")}</b>{" "}
            <span>
              <TextParts parts={textParts("news.lastChecked", { time: <NewsTime iso={shown.generated_at} now={now} inSentence /> })} />
            </span>
          </p>
        </div>
      </section>
    );
  }

  const newest = items[0];
  const rest = items.length - STRIP_MAX;
  return (
    <section className={open ? "card news open" : "card news"} aria-label={t("news.label")}>
      <button type="button" className="news-bar" aria-expanded={open} aria-controls="news-list" onClick={() => setOpen(!open)}>
        <span className="nb-dot" />
        <span className="nb-txt">
          <b>{changesCount(items.length)}</b>
          <span className="nb-sep"> · </span>
          <span className="nb-win">{t("news.window")}</span>
        </span>
        <span className="nb-last">
          <PlayerPhoto name={newest.name} src={newest.photo} size="sm" />
          <span className="nb-nm">{newest.name}</span>
          <span className={`pill ${newest.to.style}`}>{newest.to.label}</span>
        </span>
        <span className="nb-chev">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </button>
      <div className="ch news-hd">
        {heading}
        <span className="cs news-cs">{t("news.newestFirst", { changes: changesCount(items.length) })}</span>
        {allChanges}
      </div>
      <ol className="news-row" id="news-list">
        {items.slice(0, STRIP_MAX).map((item) => (
          <Item key={item.id} item={item} now={now} />
        ))}
        {rest > 0 && (
          <li className="ni-more">
            <a href={CHANGES_HREF}>
              <b>+{rest}</b> <span>{t("news.more")}</span> <em><ArrowText text={t("news.allChanges")} /></em>
            </a>
          </li>
        )}
      </ol>
      <div className="news-foot">
        {allChanges}
        <FollowX />
      </div>
    </section>
  );
}
