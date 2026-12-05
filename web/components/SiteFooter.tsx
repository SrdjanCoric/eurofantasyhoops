import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { BallIcon } from "./icons";

const PAGES = [
  ["Dashboard", "/"],
  ["Round preview", "/round-preview/"],
  ["Injury report", "/injuries/"],
  ["Player comparison", "/compare/"],
  ["Projections", "/projections/"],
  ["Price radar", "/prices/"],
].filter(([, href]) => SHOW_PREDICTIONS || href !== "/projections/");
const SITE = [
  ["Sign in", "/login/"],
  ["Your account", "/account/"],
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
