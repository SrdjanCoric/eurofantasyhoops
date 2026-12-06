"use client";

import { type ChangeEvent, Fragment, type InputHTMLAttributes, useEffect, useRef, useState } from "react";
import { CARD_HEIGHT, CARD_WIDTH, drawCard } from "@/lib/team-card-draw";
import {
  cardTotals,
  emptyCard,
  emptySlot,
  fileName,
  readSaved,
  syncTitle,
  STORAGE_KEY,
  type Group,
  type PickOption,
  type Slot,
  type TeamCard,
  type TeamCardData,
  POSITION_CAP,
  positionCounts,
} from "@/lib/team-card";

const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const PANELS: [Group, string, string][] = [
  ["S", "Starting five", "full points, on the court"],
  ["X", "Sixth man", "full points"],
  ["B", "Bench", "half points"],
  ["HC", "Head coach", ""],
];

/** The owner's Team Card Maker: the squad form, grouped like the card, and the picture beside it. */
/** Full position names for the name field's placeholder. */
const POS_NAME: Record<string, string> = { G: "Guard", F: "Forward", C: "Center" };

/** The players of one position, most expensive first, so the usual picks sit at the top of the list. */
export function byPosition(players: PickOption[], pos: string): PickOption[] {
  return players
    .filter((o) => o.slot.pos === pos)
    .slice()
    .sort((a, b) => (Number.parseFloat(b.slot.cr) || 0) - (Number.parseFloat(a.slot.cr) || 0));
}

/**
 * What a name field's dropdown offers: the coaches for the coach slot; otherwise the slot's position
 * (everyone when it has none), most expensive first, without players already in another slot, and
 * narrowed to names or club codes containing the typed text.
 */
export function pickList(
  options: { players: PickOption[]; coaches: PickOption[] },
  group: Group,
  pos: string,
  query: string,
  taken: (o: PickOption) => boolean,
): PickOption[] {
  const base =
    group === "HC"
      ? options.coaches
      : pos === "G" || pos === "F" || pos === "C"
        ? byPosition(options.players, pos)
        : options.players.slice().sort((a, b) => (Number.parseFloat(b.slot.cr) || 0) - (Number.parseFloat(a.slot.cr) || 0));
  const q = query.trim().toLowerCase();
  return base.filter((o) => !taken(o) && (!q || o.label.toLowerCase().includes(q)));
}


export default function TeamCardMaker({ players, coaches, example, asOf }: TeamCardData) {
  const [card, setCard] = useState<TeamCard>(example);
  const [message, setMessage] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(card);
  latest.current = card;

  const draw = () => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx) drawCard(ctx, latest.current);
  };

  useEffect(() => {
    setCard(syncTitle(readSaved(localStorage.getItem(STORAGE_KEY), example)));
    // The card's text is drawn in Rubik; draw again once the browser has the weights it uses.
    if (document.fonts?.load) {
      Promise.all(["800 40px Rubik", "700 20px Rubik", "500 20px Rubik"].map((f) => document.fonts.load(f)))
        .then(draw)
        .catch(() => {});
    }
  }, [example]);

  useEffect(draw, [card]);

  const change = (edited: TeamCard) => {
    const next = syncTitle(edited);
    setCard(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // A browser that refuses storage still gets a working form, only not kept between visits.
    }
  };
  const [open, setOpen] = useState<{ g: Group; i: number; query: string; active: number; top: number; left: number; width: number } | null>(null);
  const counts = positionCounts(card);
  const setSlot = (group: Group, i: number, slot: Slot) => change({ ...card, [group]: card[group].map((s, k) => (k === i ? slot : s)) });

  const typeName = (group: Group, i: number, value: string) => {
    const options: PickOption[] = group === "HC" ? coaches : players;
    const hit = options.find((o) => o.label.toLowerCase() === value.trim().toLowerCase());
    setSlot(group, i, hit ? { ...hit.slot } : { ...card[group][i], name: value });
  };

  /** A player already in a slot other than this one (picking him again would put him in the team twice). */
  const takenElsewhere = (o: PickOption, group: Group, i: number) =>
    group !== "HC" &&
    (["S", "X", "B"] as const).some((g) => card[g].some((s, k) => !(g === group && k === i) && s.name === o.slot.name && s.club === o.slot.club));

  const choose = (group: Group, i: number, o: PickOption) => {
    setSlot(group, i, { ...o.slot, pos: group === "HC" ? o.slot.pos : o.slot.pos || card[group][i].pos });
    setOpen(null);
  };

  const emptyOne = (group: Group, i: number) => {
    const next = { ...card, [group]: card[group].map((s, k) => (k === i ? emptySlot(group) : s)) };
    if (group === "S" && card.cap === i) next.cap = -1;
    change(next);
  };

  const withBlob = (use: (blob: Blob) => void) => canvas.current?.toBlob((blob) => blob && use(blob), "image/png");
  const download = () =>
    withBlob((blob) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fileName(card);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      setMessage("Saved to your Downloads folder.");
    });
  const copy = () =>
    withBlob(async (blob) => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        setMessage("Copied. Paste it straight into a post.");
      } catch {
        setMessage("This browser blocked copying. Use Download PNG instead.");
      }
    });

  const totals = cardTotals(card);
  const totalItems: [string, string, boolean][] = [["Credits used", fmt(totals.used), totals.over]];
  if (totals.left !== null) totalItems.push(["Credits left", fmt(totals.left), totals.over]);
  totalItems.push(["Slots filled", `${totals.filled} of 11`, false]);

  const group = (g: Group) => {
    const isHC = g === "HC";
    const heads = ["Name (type to search)", isHC ? "" : "Position", isHC ? "" : "No.", "Club", "Credits", "Next game", g === "S" ? "Captain" : "", ""];
    return (
      <div className="grid" id={`g-${g}`}>
        {heads.map((h, k) => (
          <div key={k} className="h">
            {h}
          </div>
        ))}
        {card[g].map((p, i) => {
          const input = (key: keyof Slot, attrs: InputHTMLAttributes<HTMLInputElement> = {}) => (
            <input
              id={`${g}${i}-${key}`}
              aria-label={key}
              value={p[key]}
              onChange={(e) => (key === "name" ? typeName(g, i, e.target.value) : setSlot(g, i, { ...p, [key]: e.target.value }))}
              {...attrs}
            />
          );
          return (
            <Fragment key={i}>
              {input("name", {
                placeholder: isHC ? "Coach name" : p.pos ? `${POS_NAME[p.pos] ?? "Player"} name or club` : "Player name or club",
                autoComplete: "off",
                role: "combobox",
                "aria-expanded": open?.g === g && open.i === i,
                "aria-controls": "pick-list",
                onFocus: (e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.select();
                  setOpen({ g, i, query: "", active: 0, top: r.bottom + 4, left: r.left, width: Math.max(r.width, 300) });
                },
                onBlur: () => setOpen(null),
                onInput: (e) => {
                  const value = (e.target as HTMLInputElement).value;
                  setOpen((o) => (o && o.g === g && o.i === i ? { ...o, query: value, active: 0 } : o));
                },
                onKeyDown: (e) => {
                  if (!open || open.g !== g || open.i !== i) return;
                  const list = pickList({ players, coaches }, g, p.pos, open.query, (o) => takenElsewhere(o, g, i));
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const step = e.key === "ArrowDown" ? 1 : -1;
                    setOpen({ ...open, active: Math.min(Math.max(open.active + step, 0), Math.max(list.length - 1, 0)) });
                  } else if (e.key === "Enter" && list[open.active]) {
                    e.preventDefault();
                    choose(g, i, list[open.active]);
                  } else if (e.key === "Escape") {
                    setOpen(null);
                  }
                },
              })}
              {isHC ? (
                <>
                  <div />
                  <div />
                </>
              ) : (
                <>
                  <select id={`${g}${i}-pos`} aria-label="position" value={p.pos} onChange={(e) => setSlot(g, i, { ...p, pos: e.target.value })}>
                    {p.pos === "" && <option value="">–</option>}
                    {(["G", "F", "C"] as const).map((v) => (
                      <option key={v} value={v} disabled={p.pos !== v && counts[v] >= POSITION_CAP[v]}>
                        {v}
                      </option>
                    ))}
                  </select>
                  {input("no", { maxLength: 2, inputMode: "numeric" })}
                </>
              )}
              {input("club", { maxLength: 4 })}
              {input("cr", { inputMode: "decimal", placeholder: "0.0" })}
              {input("next", { placeholder: "vs BAR / @ BAY", maxLength: 8 })}
              {g === "S" ? (
                <input
                  type="radio"
                  name="cap"
                  className="cap"
                  id={`S${i}-cap`}
                  aria-label="captain"
                  checked={card.cap === i}
                  onChange={() => change({ ...card, cap: i })}
                />
              ) : (
                <div />
              )}
              <button type="button" className="x" title="Empty this slot" aria-label="Empty this slot" onClick={() => emptyOne(g, i)}>
                ✕
              </button>
            </Fragment>
          );
        })}
      </div>
    );
  };

  const text = (key: "title" | "kicker" | "budget") => ({
    value: card[key],
    onChange: (e: ChangeEvent<HTMLInputElement>) => change({ ...card, [key]: e.target.value }),
  });

  return (
    <>
      <main>
        <section className="editor">
          <div>
            <h1>Team Card Maker</h1>
            <p>
              Choose the slot&apos;s position first: the list then shows only that position, most expensive first, without players already in the team. Click a name field to see the list; type a name or club code to narrow it. The game&apos;s limits apply: 4 guards, 4 forwards, 2 centers, 1 coach. Type a name or a club code (e.g. MAD) and pick from the list. Club, number, position, credits and next game fill in by
              themselves. You can change any of them.
            </p>
          </div>

          <div className="panel">
            <div className="top">
              <label className="f" style={{ flex: "2 1 220px" }}>
                Title on the card <input id="f-title" {...text("title")} />
              </label>
              <label className="f" style={{ flex: "1 1 130px" }}>
                Round <input id="f-kicker" {...text("kicker")} />
              </label>
              <label className="f" style={{ flex: "0 1 150px" }}>
                Budget in credits <input id="f-budget" type="number" step="0.1" min="0" placeholder="leave empty to hide" {...text("budget")} />
              </label>
            </div>
          </div>

          {PANELS.map(([g, title, small]) => (
            <div key={g} className="panel">
              <h2>
                {title}
                {small && (
                  <>
                    {" "}
                    <small>{small}</small>
                  </>
                )}
              </h2>
              <div className="scroll">{group(g)}</div>
            </div>
          ))}

          <div className="row" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" id="reset" onClick={() => change(structuredClone(example))}>
              Load the example team
            </button>
            <button type="button" id="clear" onClick={() => change(emptyCard())}>
              Empty everything
            </button>
          </div>
          <p className="note">
            Prices and next games come from the site data of {asOf}. Check them against the game before you post.
          </p>
        </section>

        <section className="preview">
          <div className="panel">
            <div className="totals" id="totals">
              {totalItems.map(([label, value, bad]) => (
                <div key={label} className={bad ? "over" : undefined}>
                  <span>{label}</span>
                  <b>{value}</b>
                </div>
              ))}
            </div>
            <p className={totals.warnings.length ? "note warn" : "note"} id="checks" style={{ marginTop: 8 }}>
              {totals.warnings.join(" ")}
            </p>
          </div>
          <canvas id="card" ref={canvas} width={CARD_WIDTH} height={CARD_HEIGHT} aria-label="Team card preview" />
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="primary" id="dl" onClick={download}>
              Download PNG
            </button>
            <button type="button" id="copy" onClick={copy}>
              Copy picture
            </button>
          </div>
          <div id="msg" role="status">
            {message}
          </div>
        </section>
      </main>
      {open && (() => {
        const slot = card[open.g][open.i];
        const list = pickList({ players, coaches }, open.g, slot.pos, open.query, (o) => takenElsewhere(o, open.g, open.i));
        return (
          <ul id="pick-list" role="listbox" className="pick" style={{ top: open.top, left: open.left, width: open.width }}>
            {list.length === 0 && <li className="none">No player left to pick here.</li>}
            {list.map((o, k) => (
              <li
                key={o.label}
                role="option"
                aria-selected={k === open.active}
                className={k === open.active ? "on" : undefined}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(open.g, open.i, o);
                }}
              >
                <span className="n">{o.label}</span>
                <span className="m">{o.hint}</span>
              </li>
            ))}
          </ul>
        );
      })()}
    </>
  );
}
