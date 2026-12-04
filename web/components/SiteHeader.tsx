import { seasonChip } from "@/lib/season";
import { BallIcon, CalendarIcon, SearchIcon, UserIcon } from "./icons";
import ModeToggle from "./ModeToggle";
import NavPills from "./NavPills";

/**
 * The nav row sits outside <header> so that on a phone only the slim header sticks while the pills
 * scroll away. On a wider screen the wrapper's grid places the header's items in this order and puts
 * the pills either on their own row below them or, when everything fits, between search and the chip.
 */
export default function SiteHeader({ season }: { season: string }) {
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
        <label className="search">
          <SearchIcon />
          <input
            id="site-search"
            type="search"
            placeholder="Search players, clubs…"
            aria-label="Search players and clubs"
            autoComplete="off"
          />
        </label>
        <span className="season">
          <CalendarIcon /> {seasonChip(season)}
        </span>
        <ModeToggle />
        <a className="btn" href="/login/" aria-label="Sign in">
          <UserIcon />
          <span className="lbl">Sign in</span>
        </a>
      </header>
      <NavPills />
    </div>
  );
}
