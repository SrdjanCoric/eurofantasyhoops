import { SITE_NAME } from "@/lib/page-meta";
import { seasonChip } from "@/lib/season";
import { SUPPORT_URL, X_URL } from "@/lib/social";
import HeaderSearch from "./HeaderSearch";
import LanguageMenu from "./LanguageMenu";
import { BallIcon, CalendarIcon, CupIcon, XIcon } from "./icons";
import ModeToggle from "./ModeToggle";
import NavPills from "./NavPills";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

/**
 * The nav row sits outside <header> so that on a phone only the slim header sticks while the pills
 * scroll away. On a wider screen the wrapper's grid places the header's items in this order and puts
 * the pills either on their own row below them or, when everything fits, between search and the chip.
 * Accounts are switched off, so the header has no sign-in button (components/AccountButton.tsx is kept
 * for when they come back). The "Support the site" button, the X link and the theme button share one grid cell.
 */
/** `notFound`: the not-found page, whose language menu links each language's dashboard. */
export default function SiteHeader({ season, previewRound = null, notFound = false }: { season: string; previewRound?: number | null; notFound?: boolean }) {
  return (
    <div className="masthead">
      <header className="topbar">
        <a className="brand" href={localPath("/")}>
          <span className="mark">
            <BallIcon />
          </span>
          <span>
            <b>{SITE_NAME}</b>
            <span className="sub">{t("header.tagline")}</span>
          </span>
        </a>
        <HeaderSearch />
        <span className="season" title={t("header.seasonTitle")}>
          <CalendarIcon /> {t("header.season", { season: seasonChip(season) })}
        </span>
        <span className="hdr-acts">
          <a className="tipbtn tip-hdr" href={SUPPORT_URL} target="_blank" rel="noopener">
            <CupIcon />
            <span className="lbl">{t("site.support")}</span>
          </a>
          <a className="iconbtn xbtn" href={X_URL} target="_blank" rel="noopener" aria-label={t("header.onX", { site: SITE_NAME })}>
            <XIcon />
          </a>
          <LanguageMenu home={notFound} />
          <ModeToggle />
        </span>
      </header>
      <NavPills previewRound={previewRound} />
    </div>
  );
}
