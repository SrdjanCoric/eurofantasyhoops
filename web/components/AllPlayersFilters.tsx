"use client";

import { useState } from "react";
import { usePhone } from "@/lib/fold";
import { GAMES_WINDOWS, type GamesWindow } from "@/lib/all-players";
import {
  MAX_PRICES,
  MIN_GAMES,
  NO_FILTERS,
  POSITIONS,
  anyInUse,
  foldedInUse,
  sortChoices,
  type Filters,
} from "@/lib/all-players-filters";
import { t } from "@/lib/text";

type Choice = { value: string; label: string };

type Props = {
  filters: Filters;
  onChange: (next: Filters) => void;
  /** The Club picker's abbreviations, A to Z. */
  clubs: string[];
  /** The Sort by picker's value: a listed column key, or "" for the plain "Sort by". */
  sort: string;
  onSort: (key: string) => void;
  /** How many followed players have a row in the table. */
  followed: number;
  /** Whether the fantasy analysis view is on; the button shows as pressed while it is. */
  analysis: boolean;
  onAnalysis: () => void;
  /** The games the stat columns cover: the switch's pressed button. */
  games: GamesWindow;
  onGames: (games: GamesWindow) => void;
  /** True while the clubs table shows, which none of these filters apply to. */
  hidden?: boolean;
};

type PickerField = "position" | "club" | "minGames" | "maxPrice";

/**
 * The all-players filter card. On a desktop it is two full-width rows: what the table shows (the
 * Season / Last 5 / Last 3 switch, Fantasy analysis, and Followed at the right end), then the
 * filters, the search box taking the width the others leave. On a phone the rows dissolve into
 * the two-column grid, the switch on a row of its own (see site.css).
 *
 * While Fantasy analysis is on the switch shows Season, pressed and locked: the analysis numbers
 * are season numbers. `games` is still the visitor's own choice, back when analysis is turned off.
 */
export default function AllPlayersFilters({ filters, onChange, clubs, sort, onSort, followed, analysis, onAnalysis, games, onGames, hidden = false }: Props) {
  const [open, setOpen] = useState(false);
  // A phone's half-width boxes are too narrow for the long wording.
  const phone = usePhone();
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const folded = foldedInUse(filters);
  const shownGames = analysis ? "season" : games;

  const picker = (field: PickerField, label: string, first: string, choices: Choice[]) => (
    <select className="sel" aria-label={label} value={filters[field]} onChange={(e) => set({ [field]: e.target.value })}>
      <option value="">{first}</option>
      {choices.map((c) => (
        <option key={c.value} value={c.value}>
          {c.label}
        </option>
      ))}
    </select>
  );

  return (
    <div className="card players-filters" hidden={hidden}>
      <div className={open ? "filters fold open" : "filters fold"} id="p-filters">
        <div className="frow">
          <div className="seg games-seg keep" role="group" aria-label={t("players.games")} title={analysis ? t("players.windowLocked") : undefined}>
            {GAMES_WINDOWS.map((w) => (
              <button key={w} type="button" aria-pressed={shownGames === w} disabled={analysis} onClick={() => onGames(w)}>
                {t(`players.games.${w}`)}
              </button>
            ))}
          </div>
          <button type="button" className="tgl keep" aria-pressed={analysis} onClick={onAnalysis}>
            {t("filters.analysis")}
          </button>
          <button
            type="button"
            className="tgl follow-btn"
            aria-pressed={filters.followedOnly}
            onClick={() => set({ followedOnly: !filters.followedOnly })}
          >
            {t("filters.followed", { star: followed ? "★" : "☆", count: followed })}
          </button>
        </div>
        <div className="frow">
          <label className="pfind keep">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              type="search"
              placeholder={phone ? t("filters.searchShort") : t("filters.search")}
              aria-label={t("filters.searchLabel")}
              autoComplete="off"
              value={filters.query}
              onChange={(e) => set({ query: e.target.value })}
            />
          </label>
          <button
            type="button"
            className="fold-btn only-phone"
            aria-expanded={open}
            aria-controls="p-filters"
            onClick={() => setOpen(!open)}
          >
            {t("filters.toggle")}{" "}
            <span className="fcount" hidden={folded === 0}>
              {folded}
            </span>
          </button>
          {picker("position", t("filters.position"), t("filters.position"), POSITIONS)}
          {picker("club", t("filters.club"), t("filters.club"), clubs.map((c) => ({ value: c, label: c })))}
          {picker("minGames", t("filters.minGamesLabel"), t("filters.minGames"), MIN_GAMES)}
          {picker("maxPrice", t("filters.maxPriceLabel"), t("filters.maxPrice"), MAX_PRICES)}
          <select className="sel keep" aria-label={t("filters.sortBy")} value={sort} onChange={(e) => e.target.value && onSort(e.target.value)}>
            <option value="" hidden>
              {t("filters.sortBy")}
            </option>
            {sortChoices(shownGames).map((c) => (
              <option key={c.key} value={c.key}>
                {phone ? c.phone : c.label}
              </option>
            ))}
          </select>
          <button type="button" className="btn sm ghost span2" hidden={!anyInUse(filters)} onClick={() => onChange(NO_FILTERS)}>
            {t("filters.clear")}
          </button>
        </div>
      </div>
    </div>
  );
}
