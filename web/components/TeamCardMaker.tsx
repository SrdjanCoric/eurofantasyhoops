"use client";

import { type ChangeEvent, Fragment, type InputHTMLAttributes, useEffect, useRef, useState } from "react";
import { CARD_HEIGHT, CARD_WIDTH, drawCard } from "@/lib/team-card-draw";
import {
  cardTotals,
  emptyCard,
  emptySlot,
  fileName,
  readSaved,
  STORAGE_KEY,
  type Group,
  type PickOption,
  type Slot,
  type TeamCard,
  type TeamCardData,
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

/** The pick list a name field uses: coaches for the coach slot, the slot's position when it has one, else everyone. */
export function listFor(group: Group, pos: string): string {
  if (group === "HC") return "dl-coaches";
  return pos === "G" || pos === "F" || pos === "C" ? `dl-players-${pos}` : "dl-players";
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
    setCard(readSaved(localStorage.getItem(STORAGE_KEY), example));
    // The card's text is drawn in Rubik; draw again once the browser has the weights it uses.
    if (document.fonts?.load) {
      Promise.all(["800 40px Rubik", "700 20px Rubik", "500 20px Rubik"].map((f) => document.fonts.load(f)))
        .then(draw)
        .catch(() => {});
    }
  }, [example]);

  useEffect(draw, [card]);

  const change = (next: TeamCard) => {
    setCard(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // A browser that refuses storage still gets a working form, only not kept between visits.
    }
  };
  const setSlot = (group: Group, i: number, slot: Slot) => change({ ...card, [group]: card[group].map((s, k) => (k === i ? slot : s)) });

  const typeName = (group: Group, i: number, value: string) => {
    const options: PickOption[] = group === "HC" ? coaches : players;
    const hit = options.find((o) => o.label.toLowerCase() === value.trim().toLowerCase());
    setSlot(group, i, hit ? { ...hit.slot } : { ...card[group][i], name: value });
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
              {input("name", { placeholder: isHC ? "Coach name" : p.pos ? `${POS_NAME[p.pos] ?? "Player"} name or club` : "Player name or club", autoComplete: "off", list: listFor(g, p.pos) })}
              {isHC ? (
                <>
                  <div />
                  <div />
                </>
              ) : (
                <>
                  <select id={`${g}${i}-pos`} aria-label="position" value={p.pos} onChange={(e) => setSlot(g, i, { ...p, pos: e.target.value })}>
                    {p.pos === "" && <option value="">–</option>}
                    {["G", "F", "C"].map((v) => (
                      <option key={v} value={v}>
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
              Choose the slot&apos;s position first: the list then shows only that position, most expensive first. Type a name or a club code (e.g. MAD) and pick from the list. Club, number, position, credits and next game fill in by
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
      <datalist id="dl-players">
        {players.map((o, i) => (
          <option key={i} value={o.label} label={o.hint} />
        ))}
      </datalist>
      {(["G", "F", "C"] as const).map((pos) => (
        <datalist key={pos} id={`dl-players-${pos}`}>
          {byPosition(players, pos).map((o, i) => (
            <option key={i} value={o.label} label={o.hint} />
          ))}
        </datalist>
      ))}
      <datalist id="dl-coaches">
        {coaches.map((o, i) => (
          <option key={i} value={o.label} label={o.hint} />
        ))}
      </datalist>
    </>
  );
}
