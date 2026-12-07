// check:html: reads every HTML file of a built site as text, without running its scripts, and
// reports each page that breaks a search-engine rule. Imported by a build script, which Node runs
// directly, so this module imports only Node built-ins, packages and Node-safe modules.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { SITE_URL } from "./page-meta.ts";

/** The footer's last line, which every page must show word for word. */
export const FOOTER_LINE =
  "Unofficial fan site. Not affiliated with or endorsed by Euroleague Basketball or the EuroLeague Fantasy Challenge. Club crests and player photos belong to their owners.";

/** The lines that stand in for a page's main content: a player with no game, no round scheduled. */
const NO_GAMES = "No games played this season.";
const NO_ROUND = "No round is scheduled.";
/** The site layout's link to the RSS feed of status changes (lib/news-rss.ts serves it at /news.xml). */
const FEED_LINK = 'link[rel="alternate"][type="application/rss+xml"][href="/news.xml"]';
const SHARE_TAGS = ["og:title", "og:description", "og:url", "og:type", "og:site_name", "og:image", "twitter:card"];
const MAX_DESCRIPTION = 160;
const MIN_ROSTER_NAMES = 5;

/** One broken rule: the file (relative to the output folder), the rule's name and what is wrong. */
export type HtmlFailure = { file: string; rule: string; problem: string };

type PageType = "dashboard" | "player" | "club" | "match" | "round" | "round-preview" | "list" | "text" | "login" | "account" | "not-found" | "admin";

/**
 * Every page type the check knows, by file. A file matching none fails, so a new page cannot skip
 * the rules. /about/ and /privacy/ are text pages; /compare/ is checked as one (its heading and lead)
 * until its locked block exists.
 */
const TYPES: [RegExp, PageType][] = [
  [/^index\.html$/, "dashboard"],
  [/^player\/[^/]+\/index\.html$/, "player"],
  [/^club\/[^/]+\/index\.html$/, "club"],
  [/^match\/[^/]+\/index\.html$/, "match"],
  [/^round\/\d+\/index\.html$/, "round"],
  [/^round-preview\/index\.html$/, "round-preview"],
  [/^(injuries|projections|prices)\/index\.html$/, "list"],
  [/^(compare|about|privacy)\/index\.html$/, "text"],
  [/^login\/index\.html$/, "login"],
  [/^account\/index\.html$/, "account"],
  // The owner's tools: standalone pages with no site footer, kept out of search engines.
  [/^admin\/(.+\/)?index\.html$/, "admin"],
  // Next writes the not-found page three times; 404.html is the one the host serves.
  [/^(404\.html|404\/index\.html|_not-found\/index\.html)$/, "not-found"],
];

type Page = { file: string; type: PageType | null; route: string | null; doc: Document };

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

/** The text a reader sees: script, style and template contents left out. */
function visibleText(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node.nodeType !== 1 && node.nodeType !== 9) return "";
  const tag = (node as Element).tagName;
  if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEMPLATE") return "";
  return [...node.childNodes].map(visibleText).join("");
}

const textOf = (node: Node | null) => (node === null ? "" : squash(visibleText(node)));

/** "player/x/index.html" is served at "/player/x/"; 404.html has no route of its own. */
function routeOf(file: string): string | null {
  if (file === "index.html") return "/";
  return file.endsWith("/index.html") ? `/${file.slice(0, -"index.html".length)}` : null;
}

function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"))
    .sort();
}

const metaContent = (doc: Document, selector: string) => doc.querySelector(selector)?.getAttribute("content")?.trim() ?? "";
const titleOf = (doc: Document) => squash(doc.querySelector("head > title")?.textContent ?? "");
const descriptionOf = (doc: Document) => metaContent(doc, 'meta[name="description"]');
const canonicalOf = (doc: Document) => doc.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "";

/** The round preview while it shows a round page: its canonical address is that page's, not its own. */
function mirroredRoute(page: Page): string | null {
  if (page.type !== "round-preview") return null;
  const canonical = canonicalOf(page.doc);
  const own = `${SITE_URL}${page.route}`;
  return canonical.startsWith(`${SITE_URL}/`) && canonical !== own ? canonical.slice(SITE_URL.length) : null;
}

/** Pages kept out of search engines: a "do not index" tag, and no sitemap entry. */
const UNINDEXED: PageType[] = ["login", "account", "not-found", "admin"];

/** Pages that must be listed in the sitemap: all but the unindexed ones and the round preview while it mirrors a round page. */
const belongsInSitemap = (page: Page) => page.type !== null && !UNINDEXED.includes(page.type) && mirroredRoute(page) === null;

/** A table-body row with a filled cell inside `scope`. */
const hasDataRow = (scope: Element | null) =>
  scope !== null && [...scope.querySelectorAll("tbody tr")].some((tr) => [...tr.querySelectorAll("td")].some((td) => textOf(td) !== ""));

/** A data row, or a card with text. */
const hasRowOrCard = (main: Element) => hasDataRow(main) || [...main.querySelectorAll(".card")].some((card) => textOf(card) !== "");

/** The heading and at least one paragraph of text under it, inside `scope` (by default the heading's own block). */
function hasTextSection(main: Element, scope = (heading: Element) => heading.parentElement): boolean {
  const heading = main.querySelector("h1");
  if (heading === null || textOf(heading) === "") return false;
  const after = (p: Element) => (heading.compareDocumentPosition(p) & 4) !== 0;
  return [...(scope(heading)?.querySelectorAll("p") ?? [])].some((p) => after(p) && textOf(p) !== "");
}

/** Why the page's main content is not in its HTML, or null when it is. */
function mainContentProblem(page: Page): string | null {
  const { doc, type } = page;
  const main = doc.querySelector("main") ?? doc.body;
  if (main.querySelector('[data-access="member"], [data-access="paid"]')) return null;
  const text = textOf(main);
  const title = titleOf(doc);
  switch (type) {
    case "dashboard":
      if (!hasDataRow(main.querySelector('[data-fold-id="standings-card"]'))) return "has no standings row";
      return hasDataRow(main.querySelector("#players-table")) ? null : "has no player row";
    case "player": {
      const name = /^(.+) fantasy stats, price and form \| /.exec(title)?.[1];
      if (!name || !text.includes(name)) return "does not show the player's name";
      if (hasDataRow(main.querySelector("#games-table")) || text.includes(NO_GAMES)) return null;
      return `has no game-log row and no line "${NO_GAMES}"`;
    }
    case "club": {
      const names = [...main.querySelectorAll("#roster-table tbody tr")].filter((tr) => textOf(tr.querySelector('a[href^="/player/"]')) !== "");
      return names.length >= MIN_ROSTER_NAMES ? null : `shows ${names.length} roster names, fewer than ${MIN_ROSTER_NAMES}`;
    }
    case "match": {
      const clubs = /^(.+) v (.+): Round \d+ \| /.exec(title);
      if (!clubs) return "has no club names in its title to look for";
      const missing = [clubs[1], clubs[2]].filter((name) => !text.includes(name));
      return missing.length === 0 ? null : `does not show ${missing.join(" or ")}`;
    }
    case "round-preview":
      if (mirroredRoute(page) === null) return text.includes(NO_ROUND) ? null : `has no line "${NO_ROUND}"`;
      return hasRowOrCard(main) ? null : "has no data row or card";
    case "round":
    case "list":
      return hasRowOrCard(main) ? null : "has no data row or card";
    case "text":
    case "account":
      // The account page's built HTML is its page head and the card asking to sign in.
      return hasTextSection(main) ? null : "has no heading with a paragraph of text under it";
    case "login":
      // The sign-in card puts its heading in a block of its own, with the lead under that block.
      return hasTextSection(main, (heading) => heading.closest(".card")) ? null : "has no heading with a paragraph of text under it";
    default:
      return null;
  }
}

/**
 * Headings, column headers, tiles and the comparison's row labels explain themselves through the
 * shared hint (components/Hint.tsx), never the browser's own hover text, which a phone never shows.
 */
const HINTED = "h1, h2, h3, h4, h5, h6, th, .tile, .pair, .cmp .c";

/** The hinted elements carrying browser hover text; a heading whose hover text repeats its own text explains nothing and passes. */
function titleHints(doc: Document): Element[] {
  return [...doc.querySelectorAll(`:is(${HINTED})[title]`)].filter((el) => squash(el.getAttribute("title") ?? "") !== textOf(el));
}

/** Every rule that one page breaks on its own. */
function pageFailures(page: Page): HtmlFailure[] {
  const { file, doc, type } = page;
  const failures: HtmlFailure[] = [];
  const fail = (rule: string, problem: string) => failures.push({ file, rule, problem });
  if (type === null) {
    fail("page type", "is a page type the check does not know; teach lib/check-html.ts its rules");
    return failures;
  }
  if (titleOf(doc) === "") fail("title", "has no title");
  const headings = [...doc.querySelectorAll("h1")];
  if (headings.length !== 1 || textOf(headings[0]) === "") fail("heading", `has ${headings.length} top-level headings; needs exactly one, with text`);
  if (doc.documentElement.getAttribute("lang") !== "en") fail("lang", 'does not say lang="en"');
  const noindexMissing = () => UNINDEXED.includes(type) && !/\bnoindex\b/.test(metaContent(doc, 'meta[name="robots"]'));
  // An admin page is a bare tool: no footer, description, canonical address or share tags to check.
  if (type === "admin") {
    if (noindexMissing()) fail("do not index", 'has no "noindex" robots tag');
    return failures;
  }
  for (const el of titleHints(doc)) fail("title hint", `has browser hover text on <${el.tagName.toLowerCase()}> "${textOf(el)}"; use the shared hint`);
  if (!textOf(doc.body).includes(FOOTER_LINE)) fail("footer line", "does not show the footer line word for word");
  if (doc.head.querySelector(FEED_LINK) === null) fail("feed link", "has no alternate link to the status changes feed /news.xml in its head");
  if (type === "not-found") return failures;

  const description = descriptionOf(doc);
  if (description === "") fail("description", "has no description");
  else if (description.length > MAX_DESCRIPTION) fail("description", `has a description of ${description.length} characters, over ${MAX_DESCRIPTION}`);
  const canonical = canonicalOf(doc);
  if (!canonical.startsWith(`${SITE_URL}/`) || !canonical.endsWith("/")) {
    fail("canonical", canonical === "" ? "has no canonical address" : `has canonical address ${canonical}, not on ${SITE_URL} ending in a slash`);
  }
  const missing = SHARE_TAGS.filter((tag) => metaContent(doc, tag.startsWith("og:") ? `meta[property="${tag}"]` : `meta[name="${tag}"]`) === "");
  if (missing.length > 0) fail("share tags", `has no ${missing.join(", ")}`);
  if (noindexMissing()) fail("do not index", 'has no "noindex" robots tag');
  const problem = mainContentProblem(page);
  if (problem !== null) fail("main content", problem);
  return failures;
}

/**
 * Pages sharing a value: each is reported, except the round preview with the round page it
 * mirrors, and the not-found page's copies.
 */
function sharedFailures(pages: Page[], rule: string, value: (page: Page) => string): HtmlFailure[] {
  const byValue = new Map<string, Page[]>();
  for (const page of pages) {
    const v = value(page);
    if (v !== "") byValue.set(v, [...(byValue.get(v) ?? []), page]);
  }
  const failures: HtmlFailure[] = [];
  for (const group of byValue.values()) {
    const distinct = group.filter((p, i) => p.type !== "not-found" || group.findIndex((q) => q.type === "not-found") === i);
    const mirror = distinct.find((p) => mirroredRoute(p) !== null);
    const allowed = distinct.length === 2 && mirror !== undefined && distinct.some((p) => p.route === mirroredRoute(mirror));
    if (distinct.length < 2 || allowed) continue;
    for (const page of distinct) {
      const others = distinct.filter((p) => p !== page).map((p) => p.file);
      failures.push({ file: page.file, rule, problem: `shares its ${rule} with ${others.join(", ")}` });
    }
  }
  return failures;
}

/** Each page is listed once it belongs in the sitemap, and the sitemap lists only pages that were built. */
function sitemapFailures(dir: string, pages: Page[]): HtmlFailure[] {
  const file = path.join(dir, "sitemap.xml");
  if (!existsSync(file)) return [{ file: "sitemap.xml", rule: "sitemap", problem: "is missing" }];
  const listed = new Set([...readFileSync(file, "utf8").matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)].map((m) => m[1]));
  const failures: HtmlFailure[] = [];
  const built = new Set(pages.map((p) => p.route).filter((r) => r !== null).map((r) => `${SITE_URL}${r}`));
  for (const page of pages) {
    if (page.route === null || page.type === null) continue;
    const isListed = listed.has(`${SITE_URL}${page.route}`);
    if (belongsInSitemap(page) && !isListed) failures.push({ file: page.file, rule: "sitemap", problem: "is not listed in sitemap.xml" });
    if (!belongsInSitemap(page) && isListed) failures.push({ file: page.file, rule: "sitemap", problem: "is listed in sitemap.xml but must not be" });
  }
  const unbuilt = [...listed].filter((url) => !built.has(url));
  if (unbuilt.length > 0) failures.push({ file: "sitemap.xml", rule: "sitemap", problem: `lists pages that were not built: ${unbuilt.join(", ")}` });
  return failures;
}

/** Every rule broken by the built site in `dir`; an empty list means the build passes. */
export function checkHtml(dir: string): HtmlFailure[] {
  const pages: Page[] = htmlFiles(dir).map((file) => ({
    file,
    type: TYPES.find(([pattern]) => pattern.test(file))?.[1] ?? null,
    route: routeOf(file),
    // JSDOM runs no scripts unless told to, so the check sees only what the HTML itself carries.
    doc: new JSDOM(readFileSync(path.join(dir, file), "utf8")).window.document,
  }));
  const known = pages.filter((p) => p.type !== null);
  const described = known.filter((p) => p.type !== "not-found");
  return [
    ...pages.flatMap(pageFailures),
    ...sharedFailures(known, "title", (p) => titleOf(p.doc)),
    ...sharedFailures(described, "description", (p) => descriptionOf(p.doc)),
    ...sitemapFailures(dir, pages),
  ];
}
