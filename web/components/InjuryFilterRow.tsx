"use client";

import { useState } from "react";
import { STATUSES } from "@/lib/injury-card";
import {
  NO_FILTERS,
  PHONE_SORTS,
  POSITIONS,
  PRICE_BANDS,
  foldedCount,
  inUse,
  phoneSortValue,
  type InjuryFilters,
  type InjurySort,
} from "@/lib/injury-filters";

type Props = {
  filters: InjuryFilters;
  onChange: (next: InjuryFilters) => void;
  /** The club picker's clubs, A to Z by short name, each with its rows in both lists as loaded. */
  clubs: { code: string; name: string; rows: number }[];
  sort: InjurySort;
  onSort: (sort: InjurySort) => void;
};

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

/** The filter row at the top of the injury table card, as in the mock-up's #inj-filters. */
export default function InjuryFilterRow({ filters, onChange, clubs, sort, onSort }: Props) {
  const [open, setOpen] = useState(false);
  const set = (patch: Partial<InjuryFilters>) => onChange({ ...filters, ...patch });
  const folded = foldedCount(filters);
  const toggleStatus = (key: InjuryFilters["statuses"][number]) =>
    set({ statuses: filters.statuses.includes(key) ? filters.statuses.filter((s) => s !== key) : [...filters.statuses, key] });

  return (
    <div className={open ? "filters fold open" : "filters fold"} id="inj-filters">
      <select
        className="sel only-narrow"
        id="inj-sortsel"
        aria-label="Sort by"
        value={phoneSortValue(sort)}
        onChange={(e) => onSort(PHONE_SORTS.find((s) => s.value === e.target.value)!.sort)}
      >
        {PHONE_SORTS.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
      <select className="sel" id="inj-club" aria-label="Club" value={filters.club} onChange={(e) => set({ club: e.target.value })}>
        <option value="">{`All clubs (${clubs.length})`}</option>
        {clubs.map((c) => (
          <option key={c.code} value={c.code}>
            {`${c.name} (${c.rows})`}
          </option>
        ))}
      </select>
      <div className="chips span2" role="group" aria-label="Position (pick one)">
        {POSITIONS.map((p) => (
          <Chip key={p} on={filters.position === p} onClick={() => set({ position: filters.position === p ? "" : p })}>
            {p}
          </Chip>
        ))}
      </div>
      <div className="chips span2" role="group" aria-label="Status (pick any)">
        {STATUSES.map((s) => (
          <Chip key={s.key} on={filters.statuses.includes(s.key)} onClick={() => toggleStatus(s.key)}>
            {s.label}
          </Chip>
        ))}
      </div>
      <div className="chips span2" role="group" aria-label="Price in credits (pick one)">
        {PRICE_BANDS.map((b) => (
          <Chip key={b.value} on={filters.price === b.value} onClick={() => set({ price: filters.price === b.value ? "" : b.value })}>
            {b.label}
          </Chip>
        ))}
      </div>
      <div className="chips span2" role="group" aria-label="Out next round">
        <Chip on={filters.outNext} onClick={() => set({ outNext: !filters.outNext })}>
          Out next round
        </Chip>
      </div>
      <label className="search keep">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          id="inj-search"
          type="search"
          placeholder="Search by name…"
          aria-label="Search by name"
          autoComplete="off"
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
        />
      </label>
      <button type="button" className="fold-btn only-phone" aria-expanded={open} aria-controls="inj-filters" onClick={() => setOpen(!open)}>
        Filters{" "}
        <span className="fcount" hidden={folded === 0}>
          {folded}
        </span>
      </button>
      <button type="button" className="linkbtn span2" id="inj-reset" hidden={!inUse(filters)} onClick={() => onChange(NO_FILTERS)}>
        Reset filters
      </button>
    </div>
  );
}
