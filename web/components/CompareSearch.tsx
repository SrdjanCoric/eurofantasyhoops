"use client";

import { useId, useState, type KeyboardEvent } from "react";
import PlayerPhoto from "@/components/PlayerPhoto";
import { searchPlayers, type ComparePlayer, type Slots } from "@/lib/compare";
import { usePhone } from "@/lib/fold";
import { SearchIcon } from "./icons";
import { t } from "@/lib/text";

/**
 * A search box that lists up to eight players whose name matches, best first, leaving out the ones
 * already picked. A click, or the arrow keys and Enter, picks one; Enter with none highlighted
 * picks the first, as the header search does. The box then empties.
 */
export default function CompareSearch({
  id,
  label,
  players,
  picked,
  disabled = false,
  short = false,
  onPick,
}: {
  id?: string;
  label: string;
  players: ComparePlayer[];
  picked: Slots;
  disabled?: boolean;
  /** A half-width box: on a phone its placeholder is just "Search". */
  short?: boolean;
  onPick: (code: string) => void;
}) {
  const phone = usePhone();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const results = open && !disabled ? searchPlayers(query, players, picked) : [];

  const pick = (p: ComparePlayer) => {
    onPick(p.code);
    setQuery("");
    setActive(-1);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && results.length) {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp" && results.length) {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && results.length) {
      e.preventDefault();
      pick(results[active] ?? results[0]);
    } else if (e.key === "Escape") {
      setQuery("");
      setActive(-1);
    }
  };

  return (
    <div className="search">
      <SearchIcon />
      <input
        id={id}
        type="search"
        placeholder={short && phone ? t("filters.searchShort") : t("injuries.search.placeholder")}
        aria-label={label}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={results.length > 0}
        aria-controls={listId}
        aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
        disabled={disabled}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {results.length > 0 && (
        <ul className="sugg" role="listbox" id={listId} aria-label={t("search.players")}>
          {results.map((p, i) => (
            <li
              key={p.code}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? "on" : undefined}
              // Keeps the focus in the box, so the list is still there when the click lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
            >
              <PlayerPhoto name={p.name} src={p.photo} size="sm" />
              <span>
                <span className="sg-name">{p.name}</span>
                <small>
                  {p.club.shortName}
                  {p.position ? ` · ${p.position}` : ""}
                  {p.club.left ? ` · ${t("players.left")}` : ""}
                </small>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
