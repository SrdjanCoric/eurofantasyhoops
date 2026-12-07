"use client";

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";
import { clubsFirst, matchSearch, SEARCH_PARAM, type SearchEntry } from "@/lib/search";
import { t } from "@/lib/text";
import ClubCrest from "./ClubCrest";
import { SearchIcon } from "./icons";
import PlayerPhoto from "./PlayerPhoto";
import { localPath } from "@/lib/language";

/** Each language build writes its own index, with its own words and page addresses. */
const INDEX_URL = localPath("/search-index.json");
const LIST_ID = "site-sugg";

type IndexState = { status: "idle" | "loading" | "failed" } | { status: "ready"; entries: SearchEntry[] };

async function fetchIndex(): Promise<SearchEntry[]> {
  const response = await fetch(INDEX_URL);
  if (!response.ok) throw new Error(`${INDEX_URL} answered ${response.status}`);
  const entries: unknown = await response.json();
  if (!Array.isArray(entries)) throw new Error(`${INDEX_URL} is not a list`);
  return entries as SearchEntry[];
}

// Keeps the focus in the box while the pointer is down, so the list is still there when the click lands.
const keepFocus = (event: MouseEvent) => event.preventDefault();

function Result({ entry }: { entry: SearchEntry }) {
  return (
    <a href={entry.href} onMouseDown={keepFocus}>
      {entry.kind === "player" ? (
        <PlayerPhoto name={entry.name} src={entry.image} />
      ) : (
        <ClubCrest abbreviation={entry.sub} src={entry.image} size="md" />
      )}
      <span>
        {entry.name}
        <small>{entry.sub}</small>
      </span>
    </a>
  );
}

function Group({ title, entries }: { title: string; entries: SearchEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <>
      <span className="sg-h">{title}</span>
      {entries.map((entry) => (
        <Result key={entry.href} entry={entry} />
      ))}
    </>
  );
}

/**
 * The header's search box. The first focus fetches /search-index.json, which is kept for the rest
 * of the visit; typing lists matching players and clubs as links, and the arrow keys, Enter and
 * Escape move through and leave the list as in the mock-up. An address with ?q=<text> (the site's
 * search action for search engines) opens it with that text.
 */
export default function HeaderSearch() {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState<IndexState>({ status: "idle" });
  const box = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLSpanElement>(null);

  const load = () => {
    if (index.status !== "idle") return;
    setIndex({ status: "loading" });
    fetchIndex().then(
      (entries) => setIndex({ status: "ready", entries }),
      () => setIndex({ status: "failed" }),
    );
  };

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get(SEARCH_PARAM)?.trim();
    if (!asked) return;
    setQuery(asked);
    box.current?.focus();
  }, []);

  const shown = open && query.trim() !== "" && (index.status === "ready" || index.status === "failed");

  const onBlur = (event: FocusEvent<HTMLLabelElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLLabelElement>) => {
    const links = Array.from(list.current?.querySelectorAll("a") ?? []);
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (event.key === "Escape" && shown) {
      event.preventDefault();
      // Focusing the box reopens the list, so the close has to come after it.
      box.current?.focus();
      setOpen(false);
    } else if (event.key === "ArrowDown" && shown && links.length > 0) {
      event.preventDefault();
      links[Math.min(at + 1, links.length - 1)].focus();
    } else if (event.key === "ArrowUp" && at > -1) {
      event.preventDefault();
      (at === 0 ? box.current : links[at - 1])?.focus();
    } else if (event.key === "Enter" && event.target === box.current && shown && links.length > 0) {
      event.preventDefault();
      links[0].click();
    }
  };

  let content = null;
  if (shown && index.status === "failed") {
    content = <span className="none">{t("search.failed")}</span>;
  } else if (shown && index.status === "ready") {
    const { players, clubs } = matchSearch(query, index.entries);
    content =
      players.length + clubs.length === 0 ? (
        <span className="none">{t("search.nothing", { query: query.trim() })}</span>
      ) : (
        <>
          {clubsFirst(query, clubs) && <Group title={t("search.clubs")} entries={clubs} />}
          <Group title={t("search.players")} entries={players} />
          {!clubsFirst(query, clubs) && <Group title={t("search.clubs")} entries={clubs} />}
        </>
      );
  }

  return (
    <label className="search" onBlur={onBlur} onKeyDown={onKeyDown}>
      <SearchIcon />
      <input
        ref={box}
        id="site-search"
        type="search"
        placeholder={t("search.placeholder")}
        aria-label={t("search.label")}
        autoComplete="off"
        aria-controls={LIST_ID}
        aria-expanded={shown}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          load();
          setOpen(true);
        }}
      />
      <span className="sugg" id={LIST_ID} ref={list} hidden={!shown}>
        {content}
      </span>
    </label>
  );
}
