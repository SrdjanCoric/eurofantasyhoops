"use client";

import { useState } from "react";
import { usePhone } from "@/lib/fold";
import {
  MAX_PRICES,
  MIN_GAMES,
  NO_FILTERS,
  POSITIONS,
  ROLES,
  SORT_CHOICES,
  anyInUse,
  foldedInUse,
  type Filters,
} from "@/lib/all-players-filters";

type Choice = { value: string; label: string };

type Props = {
  filters: Filters;
  onChange: (next: Filters) => void;
  /** The Club picker's abbreviations, A to Z. */
  clubs: string[];
  /** False hides the Role picker: no row carries a role yet. */
  roles: boolean;
  /** The Sort by picker's value: a listed column key, or "" for the plain "Sort by". */
  sort: string;
  onSort: (key: string) => void;
  /** How many followed players have a row in the table. */
  followed: number;
  /** Whether the fantasy analysis view is on; the button shows as pressed while it is. */
  analysis: boolean;
  onAnalysis: () => void;
  /** True while the clubs table shows, which none of these filters apply to. */
  hidden?: boolean;
};

type PickerField = "position" | "role" | "club" | "minGames" | "maxPrice";

/** The all-players filter card, as in the mock-up's #all-players card. */
export default function AllPlayersFilters({ filters, onChange, clubs, roles, sort, onSort, followed, analysis, onAnalysis, hidden = false }: Props) {
  const [open, setOpen] = useState(false);
  // A phone's half-width boxes are too narrow for the long wording.
  const phone = usePhone();
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const folded = foldedInUse(filters);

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
        <label className="pfind keep">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            type="search"
            placeholder={phone ? "Search" : "Search by name…"}
            aria-label="Search players by name"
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
          Filters{" "}
          <span className="fcount" hidden={folded === 0}>
            {folded}
          </span>
        </button>
        {picker("position", "Position", "Position", POSITIONS)}
        {roles && picker("role", "Role", "Role", ROLES)}
        {picker("club", "Club", "Club", clubs.map((c) => ({ value: c, label: c })))}
        {picker("minGames", "Minimum games", "Min. games", MIN_GAMES)}
        {picker("maxPrice", "Maximum price", "Max. price", MAX_PRICES)}
        <select className="sel keep" aria-label="Sort by" value={sort} onChange={(e) => e.target.value && onSort(e.target.value)}>
          <option value="" hidden>
            Sort by
          </option>
          {SORT_CHOICES.map((c) => (
            <option key={c.key} value={c.key}>
              {phone ? c.phone : c.label}
            </option>
          ))}
        </select>
        <button type="button" className="tgl keep" aria-pressed={analysis} onClick={onAnalysis}>
          Fantasy analysis
        </button>
        <button type="button" className="btn sm ghost span2" hidden={!anyInUse(filters)} onClick={() => onChange(NO_FILTERS)}>
          Clear filters
        </button>
        <button
          type="button"
          className="tgl follow-btn"
          aria-pressed={filters.followedOnly}
          onClick={() => set({ followedOnly: !filters.followedOnly })}
        >
          {`${followed ? "★" : "☆"} Followed (${followed})`}
        </button>
      </div>
    </div>
  );
}
