import { seasonChip } from "@/lib/season";
import HeaderSearch from "./HeaderSearch";
import { BallIcon, CalendarIcon } from "./icons";
import ModeToggle from "./ModeToggle";
import NavPills from "./NavPills";

/**
 * The nav row sits outside <header> so that on a phone only the slim header sticks while the pills
 * scroll away. On a wider screen the wrapper's grid places the header's items in this order and puts
 * the pills either on their own row below them or, when everything fits, between search and the chip.
 * Accounts are switched off, so the header has no sign-in button (components/AccountButton.tsx is kept
 * for when they come back).
 */
export default function SiteHeader({ season, previewRound = null }: { season: string; previewRound?: number | null }) {
  return (
    <div className="masthead">
      <header className="topbar">
        <a className="brand" href="/">
          <span className="mark">
            <BallIcon />
          </span>
          <span>
            <b>Euro Fantasy Hoops</b>
            <span className="sub">EuroLeague dashboard</span>
          </span>
        </a>
        <HeaderSearch />
        <span className="season" title="EuroLeague season">
          <CalendarIcon /> Season {seasonChip(season)}
        </span>
        <ModeToggle />
      </header>
      <NavPills previewRound={previewRound} />
    </div>
  );
}
