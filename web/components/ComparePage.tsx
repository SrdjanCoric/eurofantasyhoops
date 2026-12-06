"use client";

import { useEffect, useState, type CSSProperties } from "react";
import ClubCrest from "@/components/ClubCrest";
import CompareChart from "@/components/CompareChart";
import CompareRanks, { QuickRead } from "@/components/CompareRanks";
import CompareSearch from "@/components/CompareSearch";
import CompareTable from "@/components/CompareTable";
import NameWords from "@/components/NameWords";
import { LockTag, MemberLock, NO_DATA, type Backdrop, type LockProps } from "@/components/LockedBlock";
import { statusPill } from "@/lib/injury-card";
import { SIGNED_OUT_VIEW, type MemberView } from "@/lib/member-state";
import PlayerPhoto from "@/components/PlayerPhoto";
import {
  addressFor,
  bioLine,
  creditsText,
  emptySlots,
  shownPlayers,
  SLOT_COLOURS,
  SLOTS,
  slotCount,
  slotsFromAddress,
  type ComparePageProps,
  type ComparePlayer,
  type Slots,
} from "@/lib/compare";

const colour = (slot: number) => ({ "--c": SLOT_COLOURS[slot - 1] }) as CSSProperties;

function FilledSlot({ slot, player: p, onRemove }: { slot: number; player: ComparePlayer; onRemove: () => void }) {
  return (
    <article className="card slot" data-slot={slot} style={colour(slot)}>
      <button className="x" type="button" aria-label={`Remove ${p.name}`} title="Remove" onClick={onRemove}>
        ×
      </button>
      <a href={p.href} tabIndex={-1} aria-hidden="true">
        <PlayerPhoto name={p.name} src={p.photo} />
      </a>
      <div className="nm">
        {/* The colour square goes on the first-name line, so the surname has the box's full width and
            sits below the remove button. A one-name player keeps the line, with just the square. */}
        <small>
          <span className="swatch" aria-hidden="true" />
          {p.firstNames && ` ${p.firstNames}`}
        </small>
        <a href={p.href} title={p.name}>
          <NameWords name={p.surname} />
        </a>
        {p.status && (
          <>
            {" "}
            <span className={`pill ${statusPill(p.status).style}`} title={p.statusHint ?? undefined}>
              {statusPill(p.status).label}
            </span>
          </>
        )}
      </div>
      <div className="meta">
        <ClubCrest abbreviation={p.club.abbreviation} src={p.club.crest} />
        {p.club.shortName}
        {p.club.left && <small className="left-club">left</small>}
      </div>
      <div className="bot">
        <span className="meta">
          {p.position && <span className="pos">{p.position}</span>}
          {bioLine(p)}
        </span>
        <div className="bignum">
          {creditsText(p)}
          <small>credits</small>
        </div>
      </div>
    </article>
  );
}

/** The table's first heading carries the season and the other four are players: all grey bars but one. */
const BACKDROP: Backdrop = { headings: ["Per game", null, null, null, null] };

/**
 * The player comparison page: its heading, then the comparison. Without `lock` (accounts off) it is
 * open to everyone and `data` is drawn in the built page. With `lock` the comparison draws its numbers
 * only from `data` handed to it in the browser; without them `view` says what stands for it.
 */
export default function ComparePage({ lock, data, view = SIGNED_OUT_VIEW }: { lock?: LockProps; data: ComparePageProps | null; view?: MemberView }) {
  return (
    <>
      <div className="pagehead">
        <div className="eyebrow">Tools</div>
        <h1 className="h1">
          Player comparison
          <LockTag lock={lock} />
        </h1>
        <p className="small muted">Pick up to four players and see them side by side. The best value in each row is highlighted.</p>
      </div>
      {data ? (
        <div className="access-open" data-access={lock?.access.level}>
          <CompareBody {...data} />
        </div>
      ) : lock ? (
        <MemberLock {...lock} backdrop={BACKDROP} standalone view={view} />
      ) : (
        <p className="empty-line">{NO_DATA}</p>
      )}
    </>
  );
}

/**
 * The comparison below the heading. The choice of up to four players lives in the page address
 * (`?players=<slug>,…`), read once the page has loaded and rewritten on every change, so it starts
 * as the empty state.
 */
function CompareBody({ season, rankedPlayers, players }: ComparePageProps) {
  const [slots, setSlots] = useState<Slots>(emptySlots);
  useEffect(() => setSlots(slotsFromAddress(window.location.search, players)), [players]);

  const change = (next: Slots) => {
    setSlots(next);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${addressFor(next, players)}`);
  };
  const put = (index: number, code: string | null) => change(slots.map((c, i) => (i === index ? code : c)));
  const firstEmpty = slots.indexOf(null);
  const shown = shownPlayers(slots, players);
  const used = shown.length;

  return (
    <>
      <div className="slots" id="slots">
        {slots.map((code, i) => {
          const player = shown.find((s) => s.slot === i + 1)?.player;
          if (code && player) return <FilledSlot key={i} slot={i + 1} player={player} onRemove={() => put(i, null)} />;
          return (
            <article key={i} className="card slot empty" data-slot={i + 1}>
              <span className="ct">Empty slot</span>
              <CompareSearch label={`Add a player to slot ${i + 1}`} players={players} picked={slots} short onPick={(c) => put(i, c)} />
              <span className="small muted">Type a name, then pick from the list.</span>
            </article>
          );
        })}
      </div>

      <section className="card addbar" aria-label="Add player">
        <h2 className="ct">Add player</h2>
        <CompareSearch
          id="compare-add"
          label="Add a player by name"
          players={players}
          picked={slots}
          disabled={firstEmpty === -1}
          onPick={(c) => put(firstEmpty, c)}
        />
        <span className="small muted" id="slot-count">
          <b>
            {used} of {SLOTS}
          </b>{" "}
          slots used. {slotCount(used)}
        </span>
        <button className="btn sm ghost" id="compare-clear" type="button" onClick={() => change(emptySlots())}>
          Clear all
        </button>
        <p className="foot">
          An empty slot shows a search box. Type a name, pick the player from the list, and he fills the slot. The table, chart and bars
          update at once.
        </p>
      </section>

      {used > 0 && (
        <>
          <div className="grid">
            <CompareTable shown={shown} season={season} />
            <div className="stack cmp-side">
              <CompareChart shown={shown} />
              {used > 1 && <QuickRead shown={shown} />}
            </div>
          </div>
          <CompareRanks shown={shown} rankedPlayers={rankedPlayers} />
        </>
      )}
    </>
  );
}
