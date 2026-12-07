import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.resolve("app", "site.css"), "utf8");
const tokens = readFileSync(path.resolve("app", "tokens.css"), "utf8");

type Rule = { selector: string; body: string; media: string[] };

/** Every style rule in `text`, with the @media conditions around it (outermost first). Comments are dropped. */
function parse(text: string): Rule[] {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  const stack: string[] = [];
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === "{") {
      const head = src.slice(start, i).trim();
      if (head.startsWith("@")) {
        stack.push(head);
        start = i + 1;
        continue;
      }
      const end = src.indexOf("}", i);
      rules.push({ selector: head, body: src.slice(i + 1, end), media: [...stack] });
      i = end;
      start = i + 1;
    } else if (c === "}") {
      stack.pop();
      start = i + 1;
    }
  }
  return rules;
}

const rules = parse(css);
const inHover = (r: Rule) => r.media.some((m) => m.includes("(hover:hover)"));
const calm = (r: Rule) => r.media.some((m) => m.includes("(prefers-reduced-motion:no-preference)"));
/** The rules whose selector list holds `selector` as one of its items. */
const having = (selector: string) => rules.filter((r) => r.selector.split(",").map((s) => s.trim()).includes(selector));
const decl = (body: string, prop: string) => body.match(new RegExp(`(?:^|;)${prop}:([^;]+)`))?.[1];

describe("what can be clicked shows the hand cursor", () => {
  it("covers links, buttons, menus, checkbox labels and sortable headers", () => {
    const pointer = rules.filter((r) => !inHover(r) && decl(r.body, "cursor") === "pointer").flatMap((r) => r.selector.split(",").map((s) => s.trim()));
    for (const selector of ["a[href]", "button:not(:disabled)", "summary", "select", "label:has(>input[type=checkbox])", ".dt th", ".fold-tg", ".langmenu>summary"])
      expect(pointer, selector).toContain(selector);
  });
});

describe("hover and press feedback, on a mouse only", () => {
  it("puts every :hover rule inside @media (hover:hover), so a phone never keeps a stuck highlight", () => {
    const loose = rules.filter((r) => r.selector.includes(":hover") && !inHover(r)).map((r) => r.selector);
    expect(loose).toEqual([]);
  });

  it("tints a table row solid (5% text colour over the card), the sorted cell 17% accent, so the pinned Player cell stays opaque", () => {
    const row = rules.find((r) => inHover(r) && /\.dt tbody tr:not\(\.grp[^)]*\):hover td$/.test(r.selector));
    expect(row?.body).toBe("background-color:color-mix(in srgb,var(--ink) 5%,var(--card))");
    const hi = rules.find((r) => inHover(r) && /\.dt tbody tr:not\(\.grp[^)]*\):hover td\.hi$/.test(r.selector));
    expect(hi?.body).toBe("background-color:color-mix(in srgb,var(--accent) 17%,var(--card))");
  });

  it("keeps the marker rows (next game, your team, a pick) in their own accent tint on hover, a shade deeper", () => {
    for (const marker of [".next", ".me", ".pick"]) {
      const plain = rules.find((r) => inHover(r) && /\.dt tbody tr:not\(\.grp[^)]*\):hover td$/.test(r.selector))!;
      expect(plain.selector, marker).toMatch(new RegExp(`:not\\([^)]*\\${marker}[,)]`));
      const own = rules.find((r) => inHover(r) && r.selector.includes(`tr${marker}:hover td`) && !r.selector.includes("td.hi"));
      expect(own?.body, marker).toBe("background-color:color-mix(in srgb,var(--accent) 16%,var(--card))");
    }
  });

  it("fades a row tint in on hover only, so a new sort never fades the sorted column", () => {
    const fading = rules.filter((r) => /transition:/.test(r.body)).flatMap((r) => r.selector.split(",").map((s) => s.trim()));
    for (const s of fading) if (/^\.dt (tbody )?(td|th)$/.test(s) || /^\.dt tbody tr td$/.test(s)) throw new Error(`${s} fades without a hover`);
    expect(fading).toContain(".dt tbody tr:hover td");
  });

  it("gives nav pills and unpressed segment and chip buttons the line background and full text colour", () => {
    for (const selector of [".navpills a:not([aria-current]):hover", '.seg button:not([aria-pressed="true"]):hover', '.chips button:not([aria-pressed="true"]):hover']) {
      const r = having(selector).find(inHover);
      expect(r?.body, selector).toBe("background:var(--line);color:var(--ink)");
    }
  });

  it("tints a list row that is a link and turns its name to the accent text colour", () => {
    expect(having("a.lr:hover").find(inHover)?.body).toBe("background-color:color-mix(in srgb,var(--ink) 5%,var(--card))");
    expect(having("a.lr:hover .nm").find(inHover)?.body).toBe("color:var(--accent-text)");
  });

  it("turns the follow star amber", () => {
    expect(having(".dt .star:hover").find(inHover)?.body).toContain("color:var(--amber)");
  });

  it("moves a link's arrow 3px and shrinks a pressed pill or button to 0.97, with 0.12s fades, all off under reduced motion", () => {
    const arrow = having("a:hover .arw").find((r) => inHover(r) && calm(r));
    expect(arrow?.body).toBe("transform:translateX(3px)");
    const press = rules.find((r) => inHover(r) && calm(r) && r.selector.includes(".navpills a:active"));
    expect(press?.selector).toContain(".seg button:active");
    expect(press?.selector).toContain(".btn:active");
    expect(press?.body).toBe("transform:scale(.97)");
    const fades = rules.filter((r) => calm(r) && /transition:[^;]*\.12s ease/.test(r.body));
    expect(fades.length).toBeGreaterThan(0);
    // No new motion outside the calm block: every transform on hover or press waits for no-preference.
    const moving = rules.filter((r) => inHover(r) && /transform:/.test(r.body) && /:(hover|active)/.test(r.selector) && !calm(r));
    expect(moving.map((r) => r.selector).filter((s) => !s.includes(".cup"))).toEqual([]);
  });
});

describe("small text on the orange header is readable", () => {
  it("puts the fact tiles on dark glass with full-strength 11px labels", () => {
    expect(tokens).toMatch(/:root\{[^}]*--hero-tile:#00000038;/);
    const label = having(".fact span").find((r) => r.media.length === 0)!;
    expect(decl(label.body, "font-size")).toBe("var(--fs-label)");
    expect(decl(label.body, "opacity")).toBeUndefined();
  });

  it("keeps the club crest on the lighter glass it had, since a dark crest would sink into dark glass", () => {
    expect(tokens).toMatch(/:root\{[^}]*--hero-crest:#ffffff24;/);
    expect(having(".cband .crestbox")[0].body).toContain("background:var(--hero-crest)");
  });

  it("shades the top 64px of the player card so the shirt number and position read", () => {
    expect(tokens).toMatch(/:root\{[^}]*--pcard-shade:#00000073;/);
    const shade = having(".pcard.flip .pc-front::before")[0];
    expect(shade.body).toContain("height:64px");
    expect(shade.body).toContain("background:linear-gradient(to bottom,var(--pcard-shade),transparent)");
    expect(decl(having(".pcard.flip .ps")[0].body, "opacity")).toBeUndefined();
  });
});

describe("five type sizes, an 11px floor, less bold", () => {
  it("lifts the dark theme's light grey to at least 5:1 on a card", () => {
    expect(tokens).toMatch(/:root\{[^}]*--faint:#949aa5;/);
  });

  it("defines the five size tokens", () => {
    expect(css).toContain(":root{--fs-label:11px;--fs-note:12px;--fs-detail:12.5px;--fs-row:13.5px;--fs-title:15px}");
  });

  it("writes every font size under 16px as a token, but the follow star glyph and the smallest crest placeholder", () => {
    const sizes = rules.flatMap((r) =>
      [...r.body.matchAll(/font(?:-size)?:(?:[a-z0-9 ]+ )?([0-9.]+)px/g)].map((m) => ({ selector: r.selector, px: Number(m[1]) })),
    );
    const small = sizes.filter((s) => s.px < 16 && s.selector !== ".dt .star" && s.selector !== ".crest.ph.sm");
    expect(small).toEqual([]);
  });

  it("keeps the heaviest weight (800) for display numbers and titles: never on small text", () => {
    const heavy = rules.filter((r) => /font-weight:800|font:800/.test(r.body) && /var\(--fs-/.test(r.body)).map((r) => r.selector);
    expect(heavy).toEqual([]);
  });

  it("sets list rows and table names at 600, details at 500", () => {
    expect(decl(having(".lr")[0].body, "font-weight")).toBe("600");
    expect(decl(having(".dt .who")[0].body, "font-weight")).toBe("600");
    expect(decl(having(".cs")[0].body, "font-weight")).toBe("500");
    expect(decl(having(".lr .mt")[0].body, "font-weight")).toBe("500");
  });
});

describe("the player page's row of small cards has no half-empty card", () => {
  const ROW = ':is([data-fold-id="pl-minutes"],[data-fold-id="pl-consistency"],[data-fold-id="pl-shooting"])';
  const rule = (selector: string) => rules.find((r) => r.selector === `.slot>${ROW}${selector}`);

  it("makes each card a column whose tiles fill its height, from 721px up", () => {
    expect(rule("")?.body).toBe("display:flex;flex-direction:column");
    expect(rule("")?.media).toEqual(["@media (min-width:721px)"]);
    expect(rule(" .tiles")?.body).toBe("flex:1;grid-auto-rows:1fr");
  });

  it("centres each tile's content, sets its number at 24px, and stacks a card of two tiles", () => {
    expect(rule(" .tile")?.body).toBe("display:flex;flex-direction:column;justify-content:center");
    expect(rule(" .tile b")?.body).toBe("font-size:24px");
    expect(rule(" .tiles:has(>.tile:nth-child(2):last-child)")?.body).toBe("grid-template-columns:minmax(0,1fr)");
  });
});
