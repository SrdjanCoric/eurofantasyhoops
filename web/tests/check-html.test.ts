import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import RoundRoute from "@/app/(site)/round/[n]/page";
import { checkHtml, FOOTER_LINE } from "@/lib/check-html";
import { pastRoundMeta } from "@/lib/page-meta";
import { EL } from "@/lib/text-el";
import { ES } from "@/lib/text-es";
import { SR } from "@/lib/text-sr";
import { sampleData } from "./standings-helpers";

const SITE = "https://eurofantasyhoops.com";
const SUFFIX = " | Euro Fantasy Hoops";
const LEGAL =
  "Unofficial fan site. Not affiliated with or endorsed by Euroleague Basketball or the EuroLeague Fantasy Challenge. Club crests and player photos belong to their owners.";
const SHARE_TAGS = ["og:title", "og:description", "og:url", "og:type", "og:site_name", "og:image", "twitter:card"];

/** One built page, as the parts the check reads. `null` leaves a part out. */
type Page = {
  title: string | null;
  description: string | null;
  canonical: string | null;
  share: string[];
  lang: string;
  headings: string[];
  main: string;
  footer: string | null;
  /** The status changes feed's alternate link in the head; every site page carries it unless this is false. */
  feed?: boolean;
  /** The links to the page in every finished language (hreflang); every page with an address carries them unless this is false. */
  languages?: boolean;
};

/** The page at `canonical` in English and Serbian, English as x-default, as Next writes them from the page metadata. */
function languageLinks(canonical: string): string[] {
  const route = canonical.slice(SITE.length).replace(/^\/(es|sr|el)\//, "/");
  const at = { en: `${SITE}${route}`, es: `${SITE}/es${route}`, sr: `${SITE}/sr${route}`, el: `${SITE}/el${route}`, "x-default": `${SITE}${route}` };
  return Object.entries(at).map(([lang, href]) => `<link rel="alternate" hreflang="${lang}" href="${href}"/>`);
}

function html(p: Page): string {
  const head = [
    p.title === null ? "" : `<title>${p.title}</title>`,
    p.description === null ? "" : `<meta name="description" content="${p.description}"/>`,
    p.canonical === null ? "" : `<link rel="canonical" href="${p.canonical}"/>`,
    ...(p.canonical === null || p.languages === false ? [] : languageLinks(p.canonical)),
    ...p.share.map((tag) =>
      tag.startsWith("og:") ? `<meta property="${tag}" content="${tag} value"/>` : `<meta name="${tag}" content="${tag} value"/>`,
    ),
    p.feed === false ? "" : `<link rel="alternate" type="application/rss+xml" href="/news.xml"/>`,
  ].join("");
  const headings = p.headings.map((h) => `<h1>${h}</h1>`).join("");
  const footer = p.footer === null ? "" : `<footer class="footer"><p class="legal">${p.footer}</p></footer>`;
  // The page's script payload repeats the footer line; text inside scripts must never count.
  const payload = `<script>self.__next_f.push([1,"${LEGAL} No games played this season. No round is scheduled."])</script>`;
  return `<!DOCTYPE html><html lang="${p.lang}"><head><meta charSet="utf-8"/>${head}</head><body><div class="page"><header class="topbar">Euro Fantasy Hoops</header><main id="main">${headings}${p.main}</main>${footer}</div>${payload}</body></html>`;
}

/** A public page with every tag, at `route`, titled `title`. */
function publicPage(route: string, title: string, headings: string[], main: string, description = `About ${route}.`): Page {
  return {
    title: `${title}${SUFFIX}`,
    description,
    canonical: `${SITE}${route}`,
    share: SHARE_TAGS,
    lang: "en",
    headings,
    main,
    footer: LEGAL,
  };
}

const rows = (cells: string[]) => `<tbody>${cells.map((c) => `<tr><td>${c}</td></tr>`).join("")}</tbody>`;
const ROSTER = ["Markus Howard", "Timothe Luwawu", "Trent Forrest", "Khalifa Diop", "Tadas Sedekerskis"];
const roster = (names: string[]) =>
  `<table id="roster-table"><thead><tr><th>Player</th></tr></thead><tbody>${names
    .map((n, i) => `<tr><td><a href="/player/p${i}/">${n}</a></td><td>12.0</td></tr>`)
    .join("")}</tbody></table>`;
const DASHBOARD_MAIN = `<section class="card standings" data-fold="closed" data-fold-id="standings-card"><table>${rows(["Real Madrid"])}</table></section><table id="players-table">${rows(["Moses Wright"])}</table>`;
const NOT_FOUND: Page = {
  title: `Page not found${SUFFIX}`,
  description: null,
  canonical: null,
  share: [],
  lang: "en",
  headings: ["Page not found"],
  main: "<p>That page does not exist, or it has moved.</p>",
  footer: LEGAL,
};
const ROUND = (route: string) =>
  publicPage(route, "Round 16 preview: EuroLeague fantasy", ["Round preview: Round 16"], `<table id="difficulty-table">${rows(["Real Madrid"])}</table>`, "EuroLeague round 16.");

/** A correct build: one page of every known type, the round preview mirroring round 16. */
function goodPages(): Record<string, Page> {
  return {
    "index.html": publicPage("/", "EuroLeague Fantasy Dashboard", ["EuroLeague Fantasy Dashboard"], DASHBOARD_MAIN),
    "player/moses-wright/index.html": publicPage(
      "/player/moses-wright/",
      "Moses Wright fantasy stats, price and form",
      ["Moses Wright"],
      `<table id="games-table"><thead><tr><th>Rd</th></tr></thead>${rows(["R1"])}</table>`,
    ),
    "player/nemo-nobody/index.html": publicPage(
      "/player/nemo-nobody/",
      "Nemo Nobody fantasy stats, price and form",
      ["Nemo Nobody"],
      `<section class="card"><p class="empty-line">No games played this season.</p></section>`,
    ),
    "club/bas/index.html": publicPage("/club/bas/", "Baskonia: EuroLeague club profile", ["Baskonia"], roster(ROSTER)),
    "match/E2026-2/index.html": publicPage(
      "/match/E2026-2/",
      "Dubai v Real Madrid: Round 1",
      ["Round 1 · 2026/27"],
      `<section class="card"><h2>Dubai</h2><h2>Real Madrid</h2></section>`,
    ),
    "round/16/index.html": ROUND("/round/16/"),
    "round-preview/index.html": { ...ROUND("/round-preview/"), canonical: `${SITE}/round/16/` },
    "injuries/index.html": publicPage("/injuries/", "EuroLeague injury report", ["Injury report"], `<table id="inj-table">${rows(["Out"])}</table>`),
    "projections/index.html": publicPage("/projections/", "Expected Points", ["Expected points"], `<section class="card"><h2>Captain pick 1</h2></section>`),
    "prices/index.html": publicPage("/prices/", "Price Radar", ["Price radar"], `<table id="price-table">${rows(["Moses Wright"])}</table>`),
    "compare/index.html": publicPage(
      "/compare/",
      "Player Comparison",
      ["Player comparison"],
      "",
    ),
    "404.html": NOT_FOUND,
    "404/index.html": NOT_FOUND,
    "_not-found/index.html": NOT_FOUND,
  };
}

const SITEMAP_ROUTES = ["/", "/player/moses-wright/", "/player/nemo-nobody/", "/club/bas/", "/match/E2026-2/", "/round/16/", "/injuries/", "/projections/", "/prices/", "/compare/"];

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Writes the pages and a sitemap of `routes` (none when null) into a new output folder. */
function build(pages: Record<string, Page>, routes: string[] | null = SITEMAP_ROUTES): string {
  const dir = mkdtempSync(path.join(tmpdir(), "efh-out-"));
  dirs.push(dir);
  for (const [file, page] of Object.entries(pages)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), html(page));
  }
  // The text page rule needs a paragraph under the heading; the comparison's lead sits beside its heading.
  writeFileSync(
    path.join(dir, "compare/index.html"),
    html(pages["compare/index.html"]).replace(
      `<h1>Player comparison</h1>`,
      `<div class="pagehead"><h1>Player comparison</h1><p class="small muted">Pick up to four players and see them side by side.</p></div><div class="slots"><article class="card slot empty"><span class="ct">Empty slot</span></article></div>`,
    ),
  );
  if (routes !== null) {
    const urls = routes.map((r) => `<url><loc>${SITE}${r}</loc></url>`).join("");
    writeFileSync(path.join(dir, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
  }
  return dir;
}

/** The (file, rule) pairs the check reports for a build. */
const failures = async (dir: string) => (await checkHtml(dir)).map((f) => [f.file, f.rule]);

function withPage(file: string, edit: Partial<Page>): Record<string, Page> {
  const pages = goodPages();
  pages[file] = { ...pages[file], ...edit };
  return pages;
}

describe("check:html on a correct build", () => {
  it("passes a build with every known page type", async () => {
    expect(await checkHtml(build(goodPages()))).toEqual([]);
  });

  it("lets hover text stay off headings, column headers and tiles: on links, body cells and a heading repeating its own text", async () => {
    const pages = withPage("prices/index.html", {
      main: `<table id="price-table"><thead><tr><th>Player</th></tr></thead><tbody><tr><td><a href="/player/x/" title="Moses Wright">Moses Wright</a> <span class="pill" title="Ankle injury">Out</span></td></tr></tbody></table>`,
    });
    const dir = build(pages);
    const player = path.join(dir, "player/moses-wright/index.html");
    writeFileSync(player, readFileSync(player, "utf8").replace("<h1>Moses Wright</h1>", `<h1 title="Moses Wright"><span class="nw">Moses</span> <span class="nw">Wright</span></h1>`));
    expect(await checkHtml(dir)).toEqual([]);
  });

  it("checks the footer's legal line word for word", () => {
    expect(FOOTER_LINE).toBe(LEGAL);
  });

  it("accepts a page whose body is one block with the access marker, locked or not", async () => {
    for (const level of ["member", "paid"]) {
      const pages = withPage("projections/index.html", { main: `<section data-access="${level}"></section>` });
      expect(await checkHtml(build(pages))).toEqual([]);
    }
    const club = withPage("club/bas/index.html", { main: `<div data-access="paid"></div>` });
    expect(await checkHtml(build(club))).toEqual([]);
  });

  it("accepts /round-preview/ with no round scheduled: its own address, in the sitemap, with its line", async () => {
    const pages = goodPages();
    delete pages["round/16/index.html"];
    pages["round-preview/index.html"] = publicPage(
      "/round-preview/",
      "Round preview",
      ["Round preview"],
      `<section class="card pv-title"><p>No round is scheduled.</p></section>`,
    );
    const routes = SITEMAP_ROUTES.map((r) => (r === "/round/16/" ? "/round-preview/" : r));
    expect(await checkHtml(build(pages, routes))).toEqual([]);
  });
});

/** Past round pages as the site builds them from the sample data: its title, description, address and main content. */
async function withPastRounds(rounds: number[]): Promise<{ pages: Record<string, Page>; routes: string[] }> {
  const data = sampleData();
  const pages = goodPages();
  const routes = [...SITEMAP_ROUTES];
  for (const n of rounds) {
    const meta = pastRoundMeta(data, n)!;
    const main = renderToStaticMarkup(await RoundRoute({ params: Promise.resolve({ n: String(n) }) }));
    pages[`round/${n}/index.html`] = publicPage(meta.path, meta.title, [], main, meta.description);
    routes.push(meta.path);
  }
  return { pages, routes };
}

describe("check:html on past round pages", () => {
  it("accepts them as the site builds them: one heading, a data row or card, in the sitemap", async () => {
    const { pages, routes } = await withPastRounds([1, 2, 14]);
    expect(await checkHtml(build(pages, routes))).toEqual([]);
  });

  it("gives every past round its own title and a description under 160 characters", () => {
    const data = sampleData();
    const metas = data.roundPages.rounds.map((r) => pastRoundMeta(data, r.round)!);
    expect(new Set(metas.map((m) => m.title)).size).toBe(metas.length);
    expect(new Set(metas.map((m) => m.description)).size).toBe(metas.length);
    expect(metas.every((m) => m.description.length < 160)).toBe(true);
    expect(pastRoundMeta(data, 15)).toBeNull();
  });

  it("fails two past round pages sharing a description", async () => {
    const { pages, routes } = await withPastRounds([1, 2]);
    pages["round/2/index.html"] = { ...pages["round/2/index.html"], description: pages["round/1/index.html"].description };
    expect(await failures(build(pages, routes))).toEqual(
      expect.arrayContaining([
        ["round/1/index.html", "description"],
        ["round/2/index.html", "description"],
      ]),
    );
  });
});

describe("check:html fails, naming the file and the rule", () => {
  const P = "player/moses-wright/index.html";

  it.each<[string, Record<string, Page>, string, string]>([
    ["a missing title", withPage("injuries/index.html", { title: null }), "injuries/index.html", "title"],
    ["a missing title on the not-found page", withPage("404.html", { title: null }), "404.html", "title"],
    ["a missing description", withPage("injuries/index.html", { description: null }), "injuries/index.html", "description"],
    ["a description over 160 characters", withPage("injuries/index.html", { description: "x".repeat(161) }), "injuries/index.html", "description"],
    ["a missing canonical address", withPage("prices/index.html", { canonical: null }), "prices/index.html", "canonical"],
    ["a canonical address on another site", withPage("prices/index.html", { canonical: "https://example.com/prices/" }), "prices/index.html", "canonical"],
    ["a canonical address with no closing slash", withPage("prices/index.html", { canonical: `${SITE}/prices` }), "prices/index.html", "canonical"],
    ["two top-level headings", withPage(P, { headings: ["Moses Wright", "Moses Wright"] }), P, "heading"],
    ["an empty top-level heading", withPage("index.html", { headings: [" "] }), "index.html", "heading"],
    ["no top-level heading on the not-found page", withPage("404.html", { headings: [] }), "404.html", "heading"],
    ["a language other than English", withPage("prices/index.html", { lang: "sr" }), "prices/index.html", "lang"],
    ["no footer, even with the line in a script", withPage("prices/index.html", { footer: null }), "prices/index.html", "footer line"],
    ["a footer line changed by one word", withPage("prices/index.html", { footer: LEGAL.replace("Unofficial", "Official") }), "prices/index.html", "footer line"],
    ["a not-found page with no footer line", withPage("404.html", { footer: null }), "404.html", "footer line"],
    ["no link to the status changes feed", withPage("prices/index.html", { feed: false }), "prices/index.html", "feed link"],
    ["a not-found page with no link to the status changes feed", withPage("404.html", { feed: false }), "404.html", "feed link"],
    ["a player page with no game row and no empty line", withPage(P, { main: `<table id="games-table">${rows([])}</table>` }), P, "main content"],
    ["a player page whose name is not on it", withPage(P, { headings: ["Somebody Else"] }), P, "main content"],
    ["a club page with four roster names", withPage("club/bas/index.html", { main: roster(ROSTER.slice(0, 4)) }), "club/bas/index.html", "main content"],
    [
      "a match page missing the away club's name",
      withPage("match/E2026-2/index.html", { main: `<section class="card"><h2>Dubai</h2></section>` }),
      "match/E2026-2/index.html",
      "main content",
    ],
    ["a dashboard with no standings row", withPage("index.html", { main: `<table id="players-table">${rows(["Moses Wright"])}</table>` }), "index.html", "main content"],
    [
      "a dashboard with no player row",
      withPage("index.html", { main: `<section class="card standings" data-fold="closed" data-fold-id="standings-card"><table>${rows(["Real Madrid"])}</table></section>` }),
      "index.html",
      "main content",
    ],
    ["a list page with no data row or card", withPage("injuries/index.html", { main: "<p>Nothing here.</p>" }), "injuries/index.html", "main content"],
    ["a round page with no data row or card", withPage("round/16/index.html", { main: "" }), "round/16/index.html", "main content"],
    ...(
      [
        ["a column header", `<table id="price-table"><thead><tr><th title="Price in the fantasy game">Credits</th></tr></thead>${rows(["Moses Wright"])}</table>`],
        ["a heading", `<h2 title="Possessions per game">Pace</h2><table id="price-table">${rows(["Moses Wright"])}</table>`],
        ["a tile", `<div class="tile" title="Pace: possessions per game"><b>72.1</b><span>Pace</span></div><table id="price-table">${rows(["Moses Wright"])}</table>`],
        ["a status bar tile", `<div class="pair" title="Average PIR of every player game this season."><span class="k">Season avg PIR</span></div><table id="price-table">${rows(["Moses Wright"])}</table>`],
        ["a comparison label", `<div class="cmp"><span class="c" title="Possessions per game">Pace</span></div><table id="price-table">${rows(["Moses Wright"])}</table>`],
      ] as const
    ).map(([where, main]): [string, Record<string, Page>, string, string] => [
      `a browser hover text on ${where}`,
      withPage("prices/index.html", { main }),
      "prices/index.html",
      "title hint",
    ]),
    ["a page type the check does not know", { ...goodPages(), "terms/index.html": publicPage("/terms/", "Terms", ["Terms"], "<p>Text.</p>") }, "terms/index.html", "page type"],
  ])("%s", async (_, pages, file, rule) => {
    expect(await failures(build(pages))).toContainEqual([file, rule]);
  });

  it.each(SHARE_TAGS)("a page without %s", async (tag) => {
    const pages = withPage("prices/index.html", { share: SHARE_TAGS.filter((t) => t !== tag) });
    expect(await failures(build(pages))).toEqual([["prices/index.html", "share tags"]]);
  });

  it("two pages sharing a title, and two sharing a description", async () => {
    const pages = goodPages();
    pages["prices/index.html"] = { ...pages["prices/index.html"], title: pages["injuries/index.html"].title };
    pages["projections/index.html"] = { ...pages["projections/index.html"], description: pages["compare/index.html"].description };
    expect(await failures(build(pages))).toEqual(
      expect.arrayContaining([
        ["injuries/index.html", "title"],
        ["prices/index.html", "title"],
        ["compare/index.html", "description"],
        ["projections/index.html", "description"],
      ]),
    );
  });

  it("the round preview sharing a title with a round page it does not mirror", async () => {
    const pages = goodPages();
    pages["round-preview/index.html"] = { ...pages["round-preview/index.html"], canonical: `${SITE}/round-preview/` };
    const routes = [...SITEMAP_ROUTES, "/round-preview/"];
    expect(await failures(build(pages, routes))).toEqual(
      expect.arrayContaining([
        ["round-preview/index.html", "title"],
        ["round/16/index.html", "title"],
      ]),
    );
  });

  it("/round-preview/ with no round scheduled and without its line", async () => {
    const pages = goodPages();
    delete pages["round/16/index.html"];
    pages["round-preview/index.html"] = publicPage("/round-preview/", "Round preview", ["Round preview"], `<section class="card pv-title"></section>`);
    const routes = SITEMAP_ROUTES.map((r) => (r === "/round/16/" ? "/round-preview/" : r));
    expect(await failures(build(pages, routes))).toEqual([["round-preview/index.html", "main content"]]);
  });

  it("a text page with a heading and no paragraph under it", async () => {
    const pages = withPage("compare/index.html", { headings: ["Player comparison"] });
    const dir = build(pages);
    writeFileSync(path.join(dir, "compare/index.html"), html(pages["compare/index.html"]).replace("</main>", `<div class="slots"><article class="card slot empty">Empty slot</article></div></main>`));
    expect(await failures(dir)).toEqual([["compare/index.html", "main content"]]);
  });

  it("a page left out of the sitemap", async () => {
    const routes = SITEMAP_ROUTES.filter((r) => r !== "/club/bas/");
    expect(await failures(build(goodPages(), routes))).toEqual([["club/bas/index.html", "sitemap"]]);
  });

  it("a sitemap listing a page that was not built", async () => {
    expect(await failures(build(goodPages(), [...SITEMAP_ROUTES, "/club/zzz/"]))).toEqual([["sitemap.xml", "sitemap"]]);
  });

  it("a sitemap listing /round-preview/ while it mirrors a round page", async () => {
    expect(await failures(build(goodPages(), [...SITEMAP_ROUTES, "/round-preview/"]))).toEqual([["round-preview/index.html", "sitemap"]]);
  });

  it("a build with no sitemap", async () => {
    expect(await failures(build(goodPages(), null))).toContainEqual(["sitemap.xml", "sitemap"]);
  });
});

/** Another language's build of `goodPages`, as Next writes it under <lang>/: its lang, footer, titles and links. */
function translatedPages(lang: "es" | "sr" | "el", list: typeof SR | typeof ES | typeof EL, titles: Record<string, string>, compare: string): Record<string, Page> {
  const toLang = (url: string) => url.replace(SITE, `${SITE}/${lang}`);
  return Object.fromEntries(
    Object.entries(goodPages()).map(([file, p]) => [
      `${lang}/${file}`,
      {
        ...p,
        lang,
        footer: p.footer === null ? null : list["footer.legal"],
        canonical: p.canonical === null ? null : toLang(p.canonical),
        title: p.title === null ? null : `${titles[file] ?? `${p.title.replace(SUFFIX, "")} (${lang})`}${SUFFIX}`,
        main:
          file === "compare/index.html"
            ? compare
            : p.main.replaceAll('href="/player/', `href="/${lang}/player/`).replace("No games played this season.", list["player.noGames"]),
      },
    ]),
  );
}

/** The Serbian build of `goodPages`, as Next writes it under sr/: Serbian lang, footer, titles and links. */
const serbianPages = () =>
  translatedPages(
    "sr",
    SR,
    {
      "player/moses-wright/index.html": "Moses Wright: fantasy statistika, cena i forma",
      "player/nemo-nobody/index.html": "Nemo Nobody: fantasy statistika, cena i forma",
      "match/E2026-2/index.html": "Dubai – Real Madrid: 1. kolo",
    },
    "<p>Izaberite do četiri igrača.</p>",
  );

/** The Spanish build of `goodPages`, as Next writes it under es/: Spanish lang, footer, titles and links. */
const spanishPages = () =>
  translatedPages(
    "es",
    ES,
    {
      "player/moses-wright/index.html": "Moses Wright: estadísticas fantasy, precio y forma",
      "player/nemo-nobody/index.html": "Nemo Nobody: estadísticas fantasy, precio y forma",
      "match/E2026-2/index.html": "Dubai – Real Madrid: jornada 1",
    },
    "<p>Elige hasta cuatro jugadores.</p>",
  );

/** The Greek build of `goodPages`, as Next writes it under el/: Greek lang, footer, titles and links. */
const greekPages = () =>
  translatedPages(
    "el",
    EL,
    {
      "player/moses-wright/index.html": "Moses Wright: στατιστικά fantasy, τιμή και φόρμα",
      "player/nemo-nobody/index.html": "Nemo Nobody: στατιστικά fantasy, τιμή και φόρμα",
      "match/E2026-2/index.html": "Dubai – Real Madrid: αγωνιστική 1",
    },
    "<p>Επιλέξτε έως τέσσερις παίκτες.</p>",
  );

const SR_ROUTES = SITEMAP_ROUTES.map((r) => `/sr${r}`);
const bothLanguages = (edit: (sr: Record<string, Page>) => void = () => {}) => {
  const sr = serbianPages();
  edit(sr);
  return { ...goodPages(), ...sr };
};
const buildBoth = (pages = bothLanguages(), routes = [...SITEMAP_ROUTES, ...SR_ROUTES]) => build(pages, routes);

describe("check:html on the pages of every language", () => {
  it("passes English and Serbian pages together, each held to its own language's words", async () => {
    expect(await checkHtml(buildBoth())).toEqual([]);
  });

  it("fails a Serbian page that does not say lang=sr", async () => {
    const pages = bothLanguages((sr) => (sr["sr/injuries/index.html"].lang = "en"));
    expect(await checkHtml(buildBoth(pages))).toEqual([{ file: "sr/injuries/index.html", rule: "lang", problem: 'does not say lang="sr"' }]);
  });

  it("fails a Serbian page showing the English footer line", async () => {
    const pages = bothLanguages((sr) => (sr["sr/prices/index.html"].footer = LEGAL));
    expect(await failures(buildBoth(pages))).toEqual([["sr/prices/index.html", "footer line"]]);
  });

  it("fails a Serbian player page with only the English line for no games", async () => {
    const pages = bothLanguages((sr) => (sr["sr/player/nemo-nobody/index.html"].main = `<section class="card"><p>No games played this season.</p></section>`));
    expect(await failures(buildBoth(pages))).toEqual([["sr/player/nemo-nobody/index.html", "main content"]]);
  });

  it("fails a Serbian player or match page whose title is not the Serbian one", async () => {
    const pages = bothLanguages((sr) => {
      sr["sr/player/moses-wright/index.html"].title = `Moses Wright fantasy stats, price and form${SUFFIX}`;
      sr["sr/match/E2026-2/index.html"].title = `Dubai v Real Madrid: Round 1${SUFFIX}`;
    });
    expect(await failures(buildBoth(pages))).toEqual([
      ["sr/match/E2026-2/index.html", "main content"],
      ["sr/player/moses-wright/index.html", "main content"],
    ]);
  });

  it("fails a Serbian club page whose roster links the English player pages", async () => {
    const pages = bothLanguages((sr) => (sr["sr/club/bas/index.html"].main = roster(ROSTER)));
    expect(await failures(buildBoth(pages))).toEqual([["sr/club/bas/index.html", "main content"]]);
  });

  it("fails two Serbian pages sharing a title", async () => {
    const pages = bothLanguages((sr) => (sr["sr/prices/index.html"].title = sr["sr/injuries/index.html"].title));
    expect(await failures(buildBoth(pages))).toEqual([
      ["sr/injuries/index.html", "title"],
      ["sr/prices/index.html", "title"],
    ]);
  });

  it("fails a Serbian page left out of the sitemap", async () => {
    const routes = [...SITEMAP_ROUTES, ...SR_ROUTES.filter((r) => r !== "/sr/prices/")];
    expect(await failures(buildBoth(bothLanguages(), routes))).toEqual([["sr/prices/index.html", "sitemap"]]);
  });

  it("fails a page with no link to its Serbian version, a link to another page, or a link to a Serbian page that was not built", async () => {
    const pages = bothLanguages((sr) => {
      sr["sr/injuries/index.html"].languages = false;
      delete sr["sr/compare/index.html"];
    });
    const dir = buildBoth(pages, [...SITEMAP_ROUTES, ...SR_ROUTES.filter((r) => r !== "/sr/compare/")]);
    const prices = path.join(dir, "prices/index.html");
    writeFileSync(prices, readFileSync(prices, "utf8").replace(`hreflang="sr" href="${SITE}/sr/prices/"`, `hreflang="sr" href="${SITE}/sr/"`));
    const found = (await checkHtml(dir)).filter((f) => f.rule === "language links");
    expect(found.map((f) => [f.file, f.problem])).toEqual([
      ["compare/index.html", `links hreflang="sr" to ${SITE}/sr/compare/, which was not built`],
      ["prices/index.html", `links hreflang="sr" to ${SITE}/sr/, not ${SITE}/sr/prices/`],
      ["sr/injuries/index.html", 'has no hreflang="en" link'],
      ["sr/injuries/index.html", 'has no hreflang="es" link'],
      ["sr/injuries/index.html", 'has no hreflang="sr" link'],
      ["sr/injuries/index.html", 'has no hreflang="el" link'],
      ["sr/injuries/index.html", 'has no hreflang="x-default" link'],
    ]);
  });

  it("passes English, Spanish and Serbian pages together, each held to its own language's words", async () => {
    const es = spanishPages();
    const routes = [...SITEMAP_ROUTES, ...SITEMAP_ROUTES.map((r) => `/es${r}`), ...SR_ROUTES];
    expect(await checkHtml(build({ ...bothLanguages(), ...es }, routes))).toEqual([]);
  });

  it("fails a Spanish page that does not say lang=es, shows the English footer line or keeps the English title", async () => {
    const es = spanishPages();
    es["es/injuries/index.html"].lang = "en";
    es["es/prices/index.html"].footer = LEGAL;
    es["es/player/moses-wright/index.html"].title = `Moses Wright fantasy stats, price and form${SUFFIX}`;
    const routes = [...SITEMAP_ROUTES, ...SITEMAP_ROUTES.map((r) => `/es${r}`), ...SR_ROUTES];
    expect(await failures(build({ ...bothLanguages(), ...es }, routes))).toEqual([
      ["es/injuries/index.html", "lang"],
      ["es/player/moses-wright/index.html", "main content"],
      ["es/prices/index.html", "footer line"],
    ]);
  });

  it("passes English, Spanish, Serbian and Greek pages together, each held to its own language's words", async () => {
    const routes = [...SITEMAP_ROUTES, ...SITEMAP_ROUTES.map((r) => `/es${r}`), ...SR_ROUTES, ...SITEMAP_ROUTES.map((r) => `/el${r}`)];
    expect(await checkHtml(build({ ...bothLanguages(), ...spanishPages(), ...greekPages() }, routes))).toEqual([]);
  });

  it("fails a Greek page that does not say lang=el, shows the English footer line or keeps the English title", async () => {
    const el = greekPages();
    el["el/injuries/index.html"].lang = "en";
    el["el/prices/index.html"].footer = LEGAL;
    el["el/player/moses-wright/index.html"].title = `Moses Wright fantasy stats, price and form${SUFFIX}`;
    const routes = [...SITEMAP_ROUTES, ...SITEMAP_ROUTES.map((r) => `/es${r}`), ...SR_ROUTES, ...SITEMAP_ROUTES.map((r) => `/el${r}`)];
    expect(await failures(build({ ...bothLanguages(), ...spanishPages(), ...el }, routes))).toEqual([
      ["el/injuries/index.html", "lang"],
      ["el/player/moses-wright/index.html", "main content"],
      ["el/prices/index.html", "footer line"],
    ]);
  });

  it("fails an admin page built under a language", async () => {
    const pages = { ...bothLanguages(), "sr/admin/team-card/index.html": { ...NOT_FOUND, lang: "sr" } };
    expect(await failures(buildBoth(pages))).toEqual([["sr/admin/team-card/index.html", "page type"]]);
  });
});

describe("the check:html script", () => {
  const run = (dir: string) => spawnSync(process.execPath, [path.resolve("scripts", "check-html.ts"), dir], { encoding: "utf8" });

  it("exits 0 on a correct build", () => {
    const result = run(build(goodPages()));
    expect([result.status, result.stderr]).toEqual([0, ""]);
  });

  it("exits 1 and prints each failure with its file and rule", () => {
    const result = run(build(withPage("prices/index.html", { title: null })));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("prices/index.html: title:");
  });
});
