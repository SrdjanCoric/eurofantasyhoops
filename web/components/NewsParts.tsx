import { RssIcon, XIcon } from "@/components/icons";
import { RSS_PATH } from "@/lib/news-rss";
import type { StripItem } from "@/lib/news-strip";
import { X_HANDLE, X_URL } from "@/lib/social";
import { t, textParts } from "@/lib/text";
import TextParts from "@/components/TextParts";

/** A change's old tag faded, an arrow, and the new tag: the dashboard strip's and the Changes tab's. */
export function ChangeTags({ item }: { item: StripItem }) {
  return (
    <span className="ni-chg" aria-label={t("news.fromTo", { from: item.from.label, to: item.to.label })}>
      <span className={`pill ${item.from.style} was`}>{item.from.label}</span>
      <svg className="ni-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 12h13M13 6l6 6-6 6" />
      </svg>
      <span className={`pill ${item.to.style}`}>{item.to.label}</span>
    </span>
  );
}

/**
 * The RSS feed's icon, then "Also posted on X @EFHoops": under the Changes list and in the dashboard
 * strip's opened phone list.
 */
export function FollowX() {
  return (
    <p className="follow">
      <a className="fl-ic" href={RSS_PATH} title={t("news.rssTitle")} aria-label={t("news.rssLabel")}>
        <RssIcon />
      </a>
      <a className="fl-x" href={X_URL} target="_blank" rel="noopener">
        <span className="fl-ic">
          <XIcon />
        </span>
        <TextParts parts={textParts("news.alsoOnX", { handle: <b>{X_HANDLE}</b> })} />
      </a>
    </p>
  );
}
