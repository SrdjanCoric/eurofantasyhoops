import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { SUPPORT_URL, X_HANDLE, X_URL } from "@/lib/social";
import { RSS_PATH } from "@/lib/news-rss";
import { BallIcon, CupIcon, RssIcon, XIcon } from "./icons";

const PAGES = [
  ["Dashboard", "/"],
  ["Round preview", "/round-preview/"],
  ["Injury report", "/injuries/"],
  ["Player comparison", "/compare/"],
  ["Projections", "/projections/"],
  ["Price radar", "/prices/"],
].filter(([, href]) => SHOW_PREDICTIONS || href !== "/projections/");
const SITE = [
  ["About the numbers", "/about/"],
  ["Privacy", "/privacy/"],
];

function Column({ title, links }: { title: string; links: string[][] }) {
  return (
    <div>
      <h4>{title}</h4>
      {links.map(([label, href]) => (
        <a key={href} href={href}>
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
          <b>Free, no ads, made by one fan.</b> If the site helps your fantasy team, you can say thanks with a coffee.
        </p>
        <a className="tipbtn" href={SUPPORT_URL} target="_blank" rel="noopener">
          <CupIcon />
          <span>Buy me a coffee</span>
        </a>
      </div>
      <div>
        <a className="brand" href="/">
          <span className="mark">
            <BallIcon />
          </span>
          <span>
            <b>Euro Fantasy Hoops</b>
          </span>
        </a>
        <p>Stats, form, prices and injuries for EuroLeague fantasy managers. Updated after every game.</p>
        <p className="ft-follow">
          <a href={X_URL} target="_blank" rel="noopener">
            <span className="fl-ic">
              <XIcon />
            </span>
            Follow <b>{X_HANDLE}</b> on X
          </a>
          <a href={RSS_PATH}>
            <span className="fl-ic">
              <RssIcon />
            </span>
            Status changes feed (RSS)
          </a>
        </p>
      </div>
      <Column title="Pages" links={PAGES} />
      <Column title="Site" links={SITE} />
      <p className="legal">
        Unofficial fan site. Not affiliated with or endorsed by Euroleague Basketball or the EuroLeague Fantasy
        Challenge. Club crests and player photos belong to their owners.
      </p>
    </footer>
  );
}
