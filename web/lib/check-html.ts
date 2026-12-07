// check:html: reads every HTML file of a built site as text, without running its scripts, and
// reports each page that breaks a search-engine rule. English pages sit at the plain address and
// every other finished language's pages under its prefix (sr/player/<slug>/index.html); each page is
// held to the same rules, in its own language's words. Imported by a build script, which Node runs
// directly, so this module imports only Node built-ins, packages and Node-safe modules.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { localPath, SITE_LANGS, type SiteLang } from "./language.ts";
import { MAX_DESCRIPTION, SITE_URL } from "./page-meta.ts";
import { TEXT_LISTS, type TextKey } from "./text.ts";

/** A text of `lang`'s list as written, placeholders and all. */
const listed = (lang: SiteLang, key: TextKey) => TEXT_LISTS[lang][key] as string;

/** The footer's last line, which every page must show word for word in its language. */
export const footerLine = (lang: SiteLang) => listed(lang, "footer.legal");
export const FOOTER_LINE = footerLine("en");

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `key`'s text as a pattern, each placeholder matching what `holes` gives for it (any text by default). */
function textPattern(lang: SiteLang, key: TextKey, holes: Record<string, string> = {}): string {
  return listed(lang, key)
    .split(/\{(\w+)\}/)
    .map((piece, i) => (i % 2 === 1 ? (holes[piece] ?? "(.+)") : escapeRegExp(piece)))
    .join("");
}

/** A page title: the page's own title and the site name after " | ". */
const titlePattern = (own: string) => new RegExp(`^${own} \\| `);
/** The site layout's link to the RSS feed of status changes (lib/news-rss.ts serves it at /news.xml). */
const FEED_LINK = 'link[rel="alternate"][type="application/rss+xml"][href="/news.xml"]';
const SHARE_TAGS = ["og:title", "og:description", "og:url", "og:type", "og:site_name", "og:image", "twitter:card"];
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

/** What the site-wide rules read from a page; each page's own rules run while it is parsed. */
type Page = {
  file: string;
  lang: SiteLang;
  type: PageType | null;
  route: string | null;
  title: string;
  description: string;
  canonical: string;
  /** Each hreflang link's language and address. */
  languageLinks: Map<string | null, string>;
};

/** The language of a file by its first folder ("sr/…" is Serbian, anything else English) and the file within the language. */
function splitLanguage(file: string): { lang: SiteLang; rest: string } {
  const [first, ...rest] = file.split("/");
  const lang = SITE_LANGS.find((l) => l !== "en" && l === first);
  return lang === undefined ? { lang: "en", rest: file } : { lang, rest: rest.join("/") };
}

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
  const { canonical } = page;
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
function mainContentProblem(page: Page, doc: Document): string | null {
  const { type, lang, title } = page;
  const main = doc.querySelector("main") ?? doc.body;
  if (main.querySelector('[data-access="member"], [data-access="paid"]')) return null;
  const text = textOf(main);
  switch (type) {
    case "dashboard":
      if (!hasDataRow(main.querySelector('[data-fold-id="standings-card"]'))) return "has no standings row";
      return hasDataRow(main.querySelector("#players-table")) ? null : "has no player row";
    case "player": {
      const name = titlePattern(textPattern(lang, "meta.player.title")).exec(title)?.[1];
      if (!name || !text.includes(name)) return "does not show the player's name";
      const noGames = listed(lang, "player.noGames");
      if (hasDataRow(main.querySelector("#games-table")) || text.includes(noGames)) return null;
      return `has no game-log row and no line "${noGames}"`;
    }
    case "club": {
      const players = `a[href^="${localPath("/player/", lang)}"]`;
      const names = [...main.querySelectorAll("#roster-table tbody tr")].filter((tr) => textOf(tr.querySelector(players)) !== "");
      return names.length >= MIN_ROSTER_NAMES ? null : `shows ${names.length} roster names, fewer than ${MIN_ROSTER_NAMES}`;
    }
    case "match": {
      const clubs = textPattern(lang, "meta.match.clubs");
      const clubNames = titlePattern(textPattern(lang, "meta.match.title", { clubs, round: "\\d+" })).exec(title);
      if (!clubNames) return "has no club names in its title to look for";
      const missing = [clubNames[1], clubNames[2]].filter((name) => !text.includes(name));
      return missing.length === 0 ? null : `does not show ${missing.join(" or ")}`;
    }
    case "round-preview": {
      const noRound = listed(lang, "roundPreview.noRound");
      if (mirroredRoute(page) === null) return text.includes(noRound) ? null : `has no line "${noRound}"`;
      return hasRowOrCard(main) ? null : "has no data row or card";
    }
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
function pageFailures(page: Page, doc: Document): HtmlFailure[] {
  const { file, type, lang } = page;
  const failures: HtmlFailure[] = [];
  const fail = (rule: string, problem: string) => failures.push({ file, rule, problem });
  if (type === "admin" && lang !== "en") {
    fail("page type", "is an admin page in another language; /admin/ is built in English only");
    return failures;
  }
  if (type === null) {
    fail("page type", "is a page type the check does not know; teach lib/check-html.ts its rules");
    return failures;
  }
  if (titleOf(doc) === "") fail("title", "has no title");
  const headings = [...doc.querySelectorAll("h1")];
  if (headings.length !== 1 || textOf(headings[0]) === "") fail("heading", `has ${headings.length} top-level headings; needs exactly one, with text`);
  if (doc.documentElement.getAttribute("lang") !== lang) fail("lang", `does not say lang="${lang}"`);
  const noindexMissing = () => UNINDEXED.includes(type) && !/\bnoindex\b/.test(metaContent(doc, 'meta[name="robots"]'));
  // An admin page is a bare tool: no footer, description, canonical address or share tags to check.
  if (type === "admin") {
    if (noindexMissing()) fail("do not index", 'has no "noindex" robots tag');
    return failures;
  }
  for (const el of titleHints(doc)) fail("title hint", `has browser hover text on <${el.tagName.toLowerCase()}> "${textOf(el)}"; use the shared hint`);
  if (!textOf(doc.body).includes(footerLine(lang))) fail("footer line", "does not show the footer line word for word");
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
  const problem = mainContentProblem(page, doc);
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
export async function checkHtml(dir: string): Promise<HtmlFailure[]> {
  const own: HtmlFailure[] = [];
  const pages: Page[] = [];
  for (const file of htmlFiles(dir)) {
    const { lang, rest } = splitLanguage(file);
    // JSDOM runs no scripts unless told to, so the check sees only what the HTML itself carries.
    const dom = new JSDOM(readFileSync(path.join(dir, file), "utf8"));
    const doc = dom.window.document;
    const page: Page = {
      file,
      lang,
      type: TYPES.find(([pattern]) => pattern.test(rest))?.[1] ?? null,
      route: routeOf(file),
      title: titleOf(doc),
      description: descriptionOf(doc),
      canonical: canonicalOf(doc),
      languageLinks: new Map([...doc.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => [l.getAttribute("hreflang"), l.getAttribute("href") ?? ""])),
    };
    own.push(...pageFailures(page, doc));
    pages.push(page);
    // A closed window is freed only once the event loop turns; without this every page of every
    // language stays in memory and the check runs out of it.
    dom.window.close();
    await new Promise((resolve) => setImmediate(resolve));
  }
  const known = pages.filter((p) => p.type !== null);
  const described = known.filter((p) => p.type !== "not-found");
  // Titles and descriptions must differ between the pages of one language; the same page in two languages is a different page.
  const byLanguage = (list: Page[]) => SITE_LANGS.map((lang) => list.filter((p) => p.lang === lang));
  return [
    ...own,
    ...byLanguage(known).flatMap((list) => sharedFailures(list, "title", (p) => p.title)),
    ...byLanguage(described).flatMap((list) => sharedFailures(list, "description", (p) => p.description)),
    ...languageLinkFailures(pages),
    ...sitemapFailures(dir, pages),
  ];
}

/** The route of a page in another language: "/sr/injuries/" for "/injuries/" in Serbian. */
const routeIn = (page: Page, lang: SiteLang) => localPath(page.route!.slice(localPath("/", page.lang).length - 1), lang);

/**
 * A page search engines index links the same page in every finished language (hreflang), English as
 * x-default, and each of those pages was built when its language was (a build missing a whole
 * language fails the sitemap rule instead).
 */
function languageLinkFailures(pages: Page[]): HtmlFailure[] {
  const built = new Set(pages.map((p) => p.route));
  const builtLangs = new Set(pages.map((p) => p.lang));
  const failures: HtmlFailure[] = [];
  for (const page of pages) {
    if (!belongsInSitemap(page) || page.route === null) continue;
    const fail = (problem: string) => failures.push({ file: page.file, rule: "language links", problem });
    for (const lang of [...SITE_LANGS, "x-default" as const]) {
      const want = `${SITE_URL}${routeIn(page, lang === "x-default" ? "en" : lang)}`;
      const found = page.languageLinks.get(lang);
      if (found === undefined) fail(`has no hreflang="${lang}" link`);
      else if (found !== want) fail(`links hreflang="${lang}" to ${found}, not ${want}`);
      else if (builtLangs.has(lang === "x-default" ? "en" : lang) && !built.has(want.slice(SITE_URL.length))) fail(`links hreflang="${lang}" to ${want}, which was not built`);
    }
  }
  return failures;
}
