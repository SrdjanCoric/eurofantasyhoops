// The team card picture, 1080 by 1350, moved from design/team-card/team-card-maker.html: the same
// layout, colours, shapes, text and positions, drawing the same calls in the same order. Two
// deliberate changes: a named slot whose credits are not a number shows "–" without "CR", and a
// shirt with no number gets no number drawn.
import { cardTotals, creditsValue, type Slot, type TeamCard } from "./team-card.ts";

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const W = CARD_WIDTH;
const H = CARD_HEIGHT;

type Ctx = CanvasRenderingContext2D;

const T = {
  bg: "#15171b",
  ink: "#f1f2f4",
  ink2: "#a9afb9",
  accent: "#e2601f",
  accentText: "#ffab78",
  panel: "#1f2329",
  panel2: "#282d35",
  courtA: "#e9a25e",
  courtB: "#c9702a",
  paint: "#b85a1c",
  line: "rgba(255,255,255,.92)",
  plate: "#15171b",
};
/** Shirt size, and the height of one slot: shirt, name plate, accent line and the credits box (about 198). */
const SH = 62;
const SLOT_H = SH * 1.2 + 4 + 42 + 4 + 64;

const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function font(ctx: Ctx, weight: number, size: number) {
  ctx.font = `${weight} ${size}px Rubik, system-ui, sans-serif`;
}

/** The largest size, from `size` down to 12, at which `text` fits in `maxW`. */
function fit(ctx: Ctx, text: string, weight: number, size: number, maxW: number): number {
  font(ctx, weight, size);
  while (ctx.measureText(text).width > maxW && size > 12) {
    size -= 1;
    font(ctx, weight, size);
  }
  return size;
}

function ball(ctx: Ctx, x: number, y: number, r: number) {
  ctx.save();
  ctx.fillStyle = T.accent;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = T.bg;
  ctx.lineWidth = r * 0.11;
  ctx.beginPath();
  ctx.moveTo(x - r, y);
  ctx.lineTo(x + r, y);
  ctx.moveTo(x, y - r);
  ctx.lineTo(x, y + r);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x - r * 1.25, y, r * 0.95, -1, 1);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + r * 1.25, y, r * 0.95, Math.PI - 1, Math.PI + 1);
  ctx.stroke();
  ctx.restore();
}

function header(ctx: Ctx, card: TeamCard) {
  const t = cardTotals(card);
  ball(ctx, 86, 78, 32);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = T.ink2;
  font(ctx, 700, 22);
  ctx.fillText("EURO FANTASY HOOPS" + (card.kicker ? "  ·  " + card.kicker.toUpperCase() : ""), 140, 58);
  ctx.fillStyle = T.ink;
  const ts = fit(ctx, card.title || "", 800, 56, 590);
  font(ctx, 800, ts);
  ctx.fillText(card.title || "", 138, 112);
  const bw = 230;
  const bx = W - 60 - bw;
  rr(ctx, bx, 30, bw, 92, 16);
  ctx.fillStyle = t.over ? "#c0392b" : T.accent;
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff";
  font(ctx, 800, 42);
  ctx.fillText(fmt(t.used), bx + bw / 2, 80);
  font(ctx, 500, 17);
  ctx.fillStyle = "rgba(255,255,255,.88)";
  ctx.fillText(t.budget !== null ? "OF " + fmt(t.budget) + " CREDITS" : "CREDITS", bx + bw / 2, 107);
}

function footer(ctx: Ctx) {
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = T.ink2;
  font(ctx, 500, 22);
  ctx.fillText("@EFHoops", 60, H - 26);
  ctx.textAlign = "right";
  ctx.fillStyle = T.accentText;
  font(ctx, 700, 24);
  ctx.fillText("eurofantasyhoops.com", W - 60, H - 26);
}

function court(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.save();
  rr(ctx, x, y, w, h, 26);
  ctx.clip();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, T.courtA);
  g.addColorStop(1, T.courtB);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = "#000";
  for (let i = 0; i < 16; i += 2) ctx.fillRect(x + (i * w) / 16, y, w / 16, h);
  ctx.globalAlpha = 1;
  const cx = x + w / 2;
  const kw = w * 0.3;
  const kh = h * 0.42;
  ctx.fillStyle = T.paint;
  ctx.fillRect(cx - kw / 2, y, kw, kh);
  ctx.strokeStyle = T.line;
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.strokeRect(cx - kw / 2, y - 4, kw, kh + 4);
  ctx.beginPath();
  ctx.arc(cx, y + kh, kw / 2, 0, Math.PI);
  ctx.stroke();
  ctx.setLineDash([14, 14]);
  ctx.beginPath();
  ctx.arc(cx, y + kh, kw / 2, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(cx - 54, y + 26);
  ctx.lineTo(cx + 54, y + 26);
  ctx.stroke();
  const tx = w * 0.44;
  const ty = h * 0.14;
  ctx.beginPath();
  ctx.moveTo(cx - tx, y - 4);
  ctx.lineTo(cx - tx, y + ty);
  ctx.ellipse(cx, y + ty, tx, h * 0.6, 0, Math.PI, 0, true);
  ctx.lineTo(cx + tx, y - 4);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, y + h, w * 0.12, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  rr(ctx, x, y, w, h, 26);
  ctx.strokeStyle = T.line;
  ctx.lineWidth = 5;
  ctx.stroke();
}

function shirtPath(ctx: Ctx, cx: number, cy: number, s: number) {
  const X = (v: number) => cx + v * s;
  const Y = (v: number) => cy + v * s;
  ctx.beginPath();
  ctx.moveTo(X(-0.44), Y(-0.58));
  ctx.lineTo(X(-0.2), Y(-0.58));
  ctx.quadraticCurveTo(X(0), Y(-0.26), X(0.2), Y(-0.58));
  ctx.lineTo(X(0.44), Y(-0.58));
  ctx.quadraticCurveTo(X(0.3), Y(-0.22), X(0.5), Y(-0.08));
  ctx.lineTo(X(0.5), Y(0.58));
  ctx.lineTo(X(-0.5), Y(0.58));
  ctx.lineTo(X(-0.5), Y(-0.08));
  ctx.quadraticCurveTo(X(-0.3), Y(-0.22), X(-0.44), Y(-0.58));
  ctx.closePath();
}

/** One slot, drawn like the game's own: shirt, dark name plate, white box with credits and the next game. */
function slot(ctx: Ctx, p: Slot, cx: number, top: number, opts: { coach?: boolean; cap?: boolean }) {
  const s = SH;
  const cw = 224;
  const cy = top + s * 0.6;
  const isCoach = opts.coach === true;
  const empty = !p.name;
  ctx.save();
  ctx.globalAlpha = empty ? 0.35 : 1;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.35)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 7;
  shirtPath(ctx, cx, cy, s);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#15171b";
  shirtPath(ctx, cx, cy, s);
  ctx.stroke();
  ctx.save();
  shirtPath(ctx, cx, cy, s);
  ctx.clip();
  if (isCoach) {
    ctx.fillStyle = "#15171b";
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy - s * 0.3);
    ctx.lineTo(cx + 9, cy - s * 0.3);
    ctx.lineTo(cx + 13, cy + s * 0.3);
    ctx.lineTo(cx, cy + s * 0.46);
    ctx.lineTo(cx - 13, cy + s * 0.3);
    ctx.closePath();
    ctx.fillStyle = T.accent;
    ctx.fill();
  } else {
    ctx.fillStyle = T.accent;
    ctx.fillRect(cx - s, cy + s * 0.42, s * 2, s * 0.08);
  }
  ctx.restore();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (!isCoach && !empty && p.no) {
    ctx.fillStyle = "#15171b";
    font(ctx, 800, s * 0.5);
    ctx.fillText(String(p.no), cx, cy + s * 0.04);
  }
  if (opts.cap) {
    const r = 19;
    const bx = cx + s * 0.62;
    const by = cy - s * 0.3;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fillStyle = "#ffd23f";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#15171b";
    ctx.stroke();
    ctx.fillStyle = "#15171b";
    font(ctx, 800, 22);
    ctx.fillText("C", bx, by + 1);
  }
  // name plate
  const py = top + s * 1.2 + 4;
  const ph = 42;
  ctx.beginPath();
  ctx.roundRect(cx - cw / 2, py, cw, ph, [9, 9, 0, 0]);
  ctx.fillStyle = T.plate;
  ctx.fill();
  const tag = isCoach ? "HC" : p.pos || "";
  const nm = empty ? "Empty" : p.name;
  font(ctx, 500, 22);
  const tw = ctx.measureText(tag + "  ").width;
  const ns = fit(ctx, nm, 700, 25, cw - 18 - tw);
  font(ctx, 700, ns);
  const nw = ctx.measureText(nm).width;
  const x0 = cx - (tw + nw) / 2;
  ctx.textAlign = "left";
  font(ctx, 500, 22);
  ctx.fillStyle = T.accentText;
  ctx.fillText(tag, x0, py + ph / 2 + 1);
  font(ctx, 700, ns);
  ctx.fillStyle = "#fff";
  ctx.fillText(nm, x0 + tw, py + ph / 2 + 1);
  ctx.fillStyle = T.accent;
  ctx.fillRect(cx - cw / 2, py + ph, cw, 4);
  // credits and next game: credits take the wider left part in big type; the next game sits on the right
  const iy = py + ph + 4;
  const ih = 64;
  ctx.beginPath();
  ctx.roundRect(cx - cw / 2, iy, cw, ih, [0, 0, 9, 9]);
  ctx.fillStyle = "#fff";
  ctx.fill();
  const hasNext = !!p.next;
  const split = cx - cw / 2 + cw * 0.56;
  const lx = hasNext ? (cx - cw / 2 + split) / 2 : cx;
  const mid = iy + ih / 2 + 2;
  const cr = creditsValue(p.cr);
  const crT = empty || cr === null ? "–" : fmt(cr);
  const unit = empty || cr !== null ? " CR" : "";
  font(ctx, 800, 38);
  const cwid = ctx.measureText(crT).width;
  font(ctx, 700, 17);
  const uw = ctx.measureText(unit).width;
  ctx.textAlign = "left";
  ctx.fillStyle = "#111318";
  font(ctx, 800, 38);
  ctx.fillText(crT, lx - (cwid + uw) / 2, mid);
  if (unit) {
    ctx.fillStyle = "#4b5563";
    font(ctx, 700, 17);
    ctx.fillText(unit, lx - (cwid + uw) / 2 + cwid, mid + 7);
  }
  if (hasNext) {
    ctx.fillStyle = "#d1d5db";
    ctx.fillRect(split - 1, iy + 12, 2, ih - 24);
    const t = String(p.next).replace(/^vs/i, "vs").toUpperCase().replace(/^VS/, "vs");
    ctx.textAlign = "center";
    ctx.fillStyle = "#374151";
    const fs = fit(ctx, t, 700, 24, cw * 0.44 - 16);
    font(ctx, 700, fs);
    ctx.fillText(t, (split + cx + cw / 2) / 2, mid);
  }
  ctx.restore();
  ctx.textBaseline = "alphabetic";
}

/** Draws the whole card for `card` on a 1080 by 1350 canvas context. */
export function drawCard(ctx: Ctx, card: TeamCard) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = T.bg;
  ctx.fillRect(0, 0, W, H);
  header(ctx, card);
  const x0 = 60;
  const y0 = 146;
  const cw = W - 120;
  const ch = 14 + SLOT_H * 3 + 32 + 14;
  court(ctx, x0, y0, cw, ch);
  // Starters on the court by position, centres at the top; a starter with no position is not drawn.
  const order: [string, number][] = [
    ["C", 14],
    ["F", 14 + SLOT_H + 16],
    ["G", 14 + (SLOT_H + 16) * 2],
  ];
  for (const [pos, dy] of order) {
    const row = card.S.map((p, i) => [p, i] as const).filter(([p]) => (p.name ? p.pos : null) === pos);
    const spread = Math.min(0.4, 0.92 / row.length);
    row.forEach(([p, i], k) => slot(ctx, p, x0 + cw * (0.5 + (k - (row.length - 1) / 2) * spread), y0 + dy, { cap: card.cap === i }));
  }
  // lower panel: sixth man and coach on the left, bench on the right, as in the game
  const py = y0 + ch + 14;
  const ph = 44 + SLOT_H + 36 + SLOT_H + 16;
  rr(ctx, x0, py, cw, ph, 22);
  ctx.fillStyle = T.panel;
  ctx.fill();
  const leftW = 300;
  const gx = x0 + leftW;
  rr(ctx, gx, py + 14, cw - leftW - 14, ph - 28, 16);
  ctx.fillStyle = T.panel2;
  ctx.fill();
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  font(ctx, 700, 17);
  ctx.fillStyle = T.ink2;
  ctx.fillText("6TH MAN  ·  FULL POINTS", x0 + leftW / 2, py + 32);
  ctx.fillText("BENCH  ·  HALF POINTS", gx + (cw - leftW - 14) / 2, py + 40);
  ctx.fillText("HEAD COACH", x0 + leftW / 2, py + 44 + SLOT_H + 26);
  slot(ctx, card.X[0], x0 + leftW / 2, py + 44, {});
  slot(ctx, card.HC[0], x0 + leftW / 2, py + 44 + SLOT_H + 36, { coach: true });
  const bw = cw - leftW - 14;
  card.B.forEach((p, i) => slot(ctx, p, gx + bw * (i < 2 ? 0.28 + i * 0.44 : 0.28 + (i - 2) * 0.44), py + 52 + (i < 2 ? 0 : SLOT_H + 20), {}));
  footer(ctx);
}
