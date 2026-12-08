import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { SUPPORT_URL, X_HANDLE, X_URL, YOUTUBE_URL } from "@/lib/social";
import { RSS_PATH } from "@/lib/news-rss";
import { SITE_NAME } from "@/lib/page-meta";
import { t, textParts } from "@/lib/text";
import { BallIcon, CupIcon, RssIcon, XIcon, YouTubeIcon } from "./icons";
import TextParts from "./TextParts";
import { localPath } from "@/lib/language";

const PAGES = [
  [t("page.dashboard"), "/"],
  [t("page.roundPreview"), "/round-preview/"],
  [t("page.injuryReport"), "/injuries/"],
  [t("page.compare"), "/compare/"],
  [t("page.projections"), "/projections/"],
  [t("page.prices"), "/prices/"],
].filter(([, href]) => SHOW_PREDICTIONS || href !== "/projections/");
const SITE = [
  [t("page.about"), "/about/"],
  [t("page.privacy"), "/privacy/"],
];

function Column({ title, links }: { title: string; links: string[][] }) {
  return (
    <div>
      <h4>{title}</h4>
      {links.map(([label, href]) => (
        <a key={href} href={localPath(href)}>
          {label}
        </a>
      ))}
    </div>
  );
}

export default function SiteFooter() {
  return (
    <footer className="footer">
      <div className="tip-card">
        <span className="tip-ic">
          <CupIcon />
        </span>
        <p className="tip-tx">
          <TextParts parts={textParts("footer.tip", { lead: <b>{t("footer.tipLead")}</b> })} />
        </p>
        <a className="tipbtn" href={SUPPORT_URL} target="_blank" rel="noopener">
          <CupIcon />
          <span>{t("site.coffee")}</span>
        </a>
      </div>
      <div>
        <a className="brand" href={localPath("/")}>
          <span className="mark">
            <BallIcon />
          </span>
          <span>
            <b>{SITE_NAME}</b>
          </span>
        </a>
        <p>{t("site.tagline")}</p>
        <p className="ft-follow">
          <a href={X_URL} target="_blank" rel="noopener">
            <span className="fl-ic">
              <XIcon />
            </span>
            <span>
              <TextParts parts={textParts("footer.followX", { handle: <b>{X_HANDLE}</b> })} />
            </span>
          </a>
          <a href={YOUTUBE_URL} target="_blank" rel="noopener">
            <span className="fl-ic">
              <YouTubeIcon />
            </span>
            <span>
              <TextParts parts={textParts("footer.youtube", { handle: <b>{X_HANDLE}</b> })} />
            </span>
          </a>
          <a href={RSS_PATH}>
            <span className="fl-ic">
              <RssIcon />
            </span>
            <span>{t("footer.rss")}</span>
          </a>
        </p>
      </div>
      <Column title={t("footer.pages")} links={PAGES} />
      <Column title={t("footer.site")} links={SITE} />
      <p className="legal">{t("footer.legal")}</p>
    </footer>
  );
}
