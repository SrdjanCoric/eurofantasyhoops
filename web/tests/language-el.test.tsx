import { createElement, isValidElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ENGLISH_LABELS } from "@/lib/english-labels";
import { INJURY_PHRASES_EL } from "@/lib/injury-phrases-el";
import { INJURY_PHRASES_SR } from "@/lib/injury-phrases-sr";
import { dataTerms, keepsTerm, NEVER_TRANSLATED } from "@/lib/never-translate";
import { readSiteData, type NoteParts } from "@/lib/site-data";
import { EN } from "@/lib/text-en";
import { EL, GREEK_ENGLISH_LABELS, SAME_AS_ENGLISH } from "@/lib/text-el";
import NOTE_CASES from "./fixtures/injury-notes.json";

vi.mock("next/navigation", () => ({ usePathname: () => "/injuries/", notFound: () => { throw new Error("not found"); } }));

type Entry = string | Record<string, string>;
const forms = (entry: Entry) => (typeof entry === "string" ? [entry] : Object.values(entry));
const holes = (entry: Entry) => new Set(forms(entry).flatMap((text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1])));
const keys = Object.keys(EN) as (keyof typeof EN)[];
const en = (key: keyof typeof EN) => EN[key] as Entry;
const el = (key: keyof typeof EN) => EL[key] as Entry;

// ---------------------------------------------------------------------------------------------------
// The Greek list: every English entry, in modern Greek in Greek script, with the same placeholders,
// Greek plural forms, the agreed terms kept and every name in Latin letters.

/** A decimal point as English writes it ("50.4"); Greek writes "50,4" and groups thousands with a dot ("15.431"). */
const ENGLISH_DECIMAL = /(?<![\d.])\d+\.(\d{1,2}|\d{4,})(?![\d.])/;

/** English words the Greek site keeps: the table headers it shows in English, and "Final Four", as Greek writes it. */
const GREEK_TOO = new Set(["Fantasy", "Status", "Start", "Spread", "Starts", "Zone", "Final"]);

/** Words in Latin letters a Greek entry may hold besides the agreed terms and the headers. */
const LATIN_ALLOWED = /^(vs|VS|Elo|IP|RSS|Google|YouTube|email|Cloudflare|browser|cookies|Final|Four|break|even|Break|Hit|Opp|OREB|DREB|TOV|FT|rate|PIR|scored|allowed|Next|game|Return|Misses|Team|Spread|Above|avg|Q|OT|k|X|Fantasy|fantasy|EuroLeague|Euroleague|Basketball|Challenge|Euro|Hoops|Dunkest|MVP|FPI|USG|TS|eFG|FPT|PPS|GP|Min|Pos|PF|FD|PTS|REB|AST|MIN|Reb|Ast|Stl|Blk|TO|PM|PA|P|M|A|L|W|S|G|F|C|H|OReb|DReb|FTM|FTA|Cr|Δ|Max|pts|Last|average|Defence|position|Consistency)$/;

describe("the Greek text list", () => {
  it("has every English entry and nothing else", () => {
    expect(Object.keys(EL).sort()).toEqual([...keys].sort());
  });

  it("fills the same placeholders as English", () => {
    const wrong = keys.filter((key) => [...holes(en(key))].sort().join() !== [...holes(el(key))].sort().join());
    expect(wrong).toEqual([]);
  });

  it("gives Greek's two plural forms, and only where English counts", () => {
    const plural = keys.filter((key) => typeof el(key) !== "string");
    expect(plural.length).toBeGreaterThan(40);
    for (const key of plural) {
      expect(Object.keys(el(key)).sort(), key).toEqual(["one", "other"]);
      expect(typeof en(key) !== "string" || holes(en(key)).has("count"), key).toBe(true);
    }
  });

  it("keeps every agreed term the English entry has", () => {
    const lost = keys.flatMap((key) =>
      NEVER_TRANSLATED.filter((term) => forms(en(key)).some((text) => keepsTerm(text, term)) && !forms(el(key)).every((text) => keepsTerm(text, term))).map(
        (term) => `${key}: ${term}`,
      ),
    );
    expect(lost).toEqual([]);
  });

  it("writes Greek in Greek script: Latin letters only for the agreed terms, headers and names, angle quotes, and no \";\" mid-sentence", () => {
    const labels = new Set<string>([...ENGLISH_LABELS, ...GREEK_ENGLISH_LABELS, ...SAME_AS_ENGLISH]);
    const latin = keys
      .filter((key) => !labels.has(key))
      .flatMap((key) =>
        forms(el(key))
          .join(" ")
          .replace(/\{\w+\}/g, " ")
          .match(/[A-Za-z]+/g)
          ?.filter((word) => !LATIN_ALLOWED.test(word))
          .map((word) => `${key}: ${word}`) ?? [],
      );
    expect(latin).toEqual([]);
    expect(keys.flatMap((key) => forms(el(key)).filter((text) => /[“”"]/.test(text)).map((text) => `${key}: ${text}`))).toEqual([]);
    // ";" is the Greek question mark: a pause inside a sentence is the raised dot "·". So a ";" only
    // ends a question: the text ends there, or the next sentence (or a placeholder) starts.
    expect(keys.flatMap((key) => forms(el(key)).filter((text) => /;(?!\s*$|\s+[{\p{Lu}])/u.test(text)).map((text) => `${key}: ${text}`))).toEqual([]);
    expect(forms(el("status.round"))).toEqual(["Αγωνιστική"]);
  });

  it("differs from English except where the entry is only placeholders, signs, agreed short forms and headers", () => {
    const same = keys.filter((key) => JSON.stringify(en(key)) === JSON.stringify(el(key)));
    expect(same.sort()).toEqual([...new Set(SAME_AS_ENGLISH)].sort());
    const labels = [...ENGLISH_LABELS, ...GREEK_ENGLISH_LABELS];
    for (const key of SAME_AS_ENGLISH.filter((k) => !labels.includes(k))) {
      const words = forms(el(key)).join(" ").replace(/\{\w+\}/g, " ").match(/\p{L}+/gu) ?? [];
      expect(words.filter((w) => w.length > 4 && !GREEK_TOO.has(w) && !NEVER_TRANSLATED.some((term) => term.toLowerCase().includes(w.toLowerCase()))), key).toEqual([]);
    }
  });

  it("keeps every table and column header in English, and only short labels, never a sentence", () => {
    for (const key of [...ENGLISH_LABELS, ...GREEK_ENGLISH_LABELS]) {
      expect(EL[key], key).toEqual(EN[key]);
      const text = forms(el(key)).join(" ").replace(/\{\w+\}/g, "");
      expect(text.length <= 30 && !/[!?:;]\s*$|\p{Ll}[.!?]\s+\p{Lu}\p{Ll}/u.test(text), `${key}: ${text}`).toBe(true);
    }
  });

  it("calls the top percentile band one of the league's best, and the site one fan's", () => {
    expect([EL["pct.grade.best"], EL["pct.legend.best"]]).toEqual(["από τους καλύτερους της λίγκας", "Από τους καλύτερους της λίγκας"]);
    expect(EL["footer.legal"]).toMatch(/^Ανεπίσημη σελίδα φιλάθλου\. /);
  });
});

// ---------------------------------------------------------------------------------------------------
// The Greek build: every page, in Greek, under /el/.

type Meta = { title?: unknown; description?: unknown; alternates?: { canonical?: string; languages?: Record<string, string> } };
type Route = { default: (props: never) => ReactNode | Promise<ReactNode>; metadata?: Meta; generateMetadata?: (props: never) => Promise<Meta>; generateStaticParams?: () => Promise<Record<string, string>[]> };

const ROUTES: Record<string, () => Promise<unknown>> = {
  "/": () => import("@/app/(site)/page"),
  "/about/": () => import("@/app/(site)/about/page"),
  "/privacy/": () => import("@/app/(site)/privacy/page"),
  "/injuries/": () => import("@/app/(site)/injuries/page"),
  "/prices/": () => import("@/app/(site)/prices/page"),
  "/compare/": () => import("@/app/(site)/compare/page"),
  "/round-preview/": () => import("@/app/(site)/round-preview/page"),
  "/round/[n]/": () => import("@/app/(site)/round/[n]/page"),
  "/club/[code]/": () => import("@/app/(site)/club/[code]/page"),
  "/match/[id]/": () => import("@/app/(site)/match/[id]/page"),
  "/player/[slug]/": () => import("@/app/(site)/player/[slug]/page"),
  "404": () => import("@/app/(site)/not-found"),
};

const data = readSiteData();
const fromData = dataTerms(data);
const props = (params?: Record<string, string>) => (params ? { params: Promise.resolve(params) } : {}) as never;

async function html(node: ReactNode | Promise<ReactNode>): Promise<string> {
  const resolved = await node;
  return renderToStaticMarkup(isValidElement(resolved) ? resolved : <>{resolved}</>);
}

/** Loads `ROUTES` and the site layout as the Greek build does, with `list` as the Greek list. */
async function greekBuild(list: "marked" | "real") {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SITE_LANG", "el");
  if (list === "marked") {
    const { markedList } = await import("@/lib/text-guard");
    const mark = async (original: () => Promise<{ EL: Record<string, unknown> }>) => ({ ...(await original()), EL: markedList((await original()).EL) });
    vi.doMock("@/lib/text-el.ts", mark);
    vi.doMock("@/lib/text-el", mark);
    // Loading the guard loaded the real list; start over so the pages read the marked one.
    vi.resetModules();
  }
  const routes: Record<string, Route> = {};
  for (const [route, load] of Object.entries(ROUTES)) routes[route] = (await load()) as Route;
  const Layout = (await import("@/app/(site)/layout")).default as ComponentType<{ children: ReactNode }>;
  const guard = await import("@/lib/text-guard");
  return { routes, Layout, guard };
}

function restore() {
  vi.doUnmock("@/lib/text-el.ts");
  vi.doUnmock("@/lib/text-el");
  vi.unstubAllEnvs();
  vi.resetModules();
}

describe("every Greek page takes its words from the Greek list (the guard against new English)", () => {
  let build: Awaited<ReturnType<typeof greekBuild>>;
  beforeAll(async () => {
    build = await greekBuild("marked");
  }, 120_000);
  afterAll(restore);

  it("leaves nothing unlisted in the header, footer and dashboard", async () => {
    const page = await html(createElement(build.Layout, null, await build.routes["/"].default(props())));
    const doc = new DOMParser().parseFromString(page, "text/html");
    expect(doc.querySelector("header")?.textContent).toContain("⟦Πίνακας ελέγχου της EuroLeague⟧");
    expect(build.guard.leftovers(doc.body, fromData)).toEqual([]);
  });

  for (const route of Object.keys(ROUTES).filter((r) => r !== "/")) {
    it(`leaves nothing unlisted on ${route}`, async () => {
      const page = build.routes[route];
      const all = page.generateStaticParams ? await page.generateStaticParams() : [undefined];
      const found = new Map<string, string>();
      for (const params of all) {
        const meta = page.generateMetadata ? await page.generateMetadata(props(params)) : (page.metadata ?? {});
        const left = [meta.title, meta.description]
          .filter((v): v is string => typeof v === "string")
          .flatMap((v) => (build.guard.unlisted(v, fromData) ? [`metadata "${v}" → ${build.guard.unlisted(v, fromData)}`] : []));
        const doc = new DOMParser().parseFromString(await html(page.default(props(params))), "text/html");
        const decimals = [...(doc.body.textContent ?? "").matchAll(new RegExp(ENGLISH_DECIMAL, "g"))].map((m) => `English decimal "${m[0]}"`);
        for (const l of [...left, ...build.guard.leftovers(doc.body, fromData), ...decimals]) if (!found.has(l)) found.set(l, JSON.stringify(params ?? {}));
      }
      expect([...found].map(([l, where]) => `${where} ${l}`)).toEqual([]);
    }, 600_000);
  }
});

describe("the comparison page with players chosen, in Greek", () => {
  let build: Awaited<ReturnType<typeof greekBuild>>;
  beforeAll(async () => {
    build = await greekBuild("marked");
  }, 120_000);
  afterAll(restore);

  it("reads the table and chart notes from the Greek list, with no other English", async () => {
    const { FOUR, renderCompare } = await import("./compare-helpers");
    const view = renderCompare({ players: FOUR });
    const feet = [...view.container.querySelectorAll("p.foot")].map((p) => p.textContent ?? "");
    for (const note of [EL["compare.tableNote"], EL["compare.chartNote"]]) expect(feet.some((f) => f.includes(note))).toBe(true);
    const found = build.guard.leftovers(view.container, fromData).filter((l) => !/Login|Sasha|Moses|Nadir|Aliou/.test(l));
    expect(found).toEqual([]);
  });
});

describe("the Greek pages", () => {
  let build: Awaited<ReturnType<typeof greekBuild>>;
  let player: Document;
  let playerMeta: Meta;
  const moses = data.players.find((p) => p.slug === "moses-wright")!;
  beforeAll(async () => {
    build = await greekBuild("real");
    const route = build.routes["/player/[slug]/"];
    playerMeta = await route.generateMetadata!(props({ slug: moses.slug }));
    const body = await html(createElement(build.Layout, null, await route.default(props({ slug: moses.slug }))));
    player = new DOMParser().parseFromString(body, "text/html");
  }, 120_000);
  afterAll(restore);

  it("say lang=el and read in Greek", () => {
    expect(player.documentElement.getAttribute("lang")).toBe("el");
    expect(player.querySelector("footer")?.textContent).toContain(EL["footer.legal"]);
    expect(playerMeta.title).toBe(`${moses.name}: στατιστικά fantasy, τιμή και φόρμα | Euro Fantasy Hoops`);
  });

  it("link every site page under /el/, and the data files and images at the plain address", () => {
    const links = [...player.querySelectorAll("a[href^='/']")].map((a) => a.getAttribute("href")!);
    expect(links.length).toBeGreaterThan(20);
    // The language menu links the other languages on purpose; the status changes feed is one English feed.
    const outside = links.filter((href) => !href.startsWith("/el/") && href !== "/news.xml" && !player.querySelector(`.langmenu a[href="${href}"]`));
    expect(outside).toEqual([]);
  });

  it("give the canonical address under /el/", () => {
    expect(playerMeta.alternates?.canonical).toBe(`https://eurofantasyhoops.com/el/player/${moses.slug}/`);
    expect(playerMeta.alternates?.languages?.el).toBe(`https://eurofantasyhoops.com/el/player/${moses.slug}/`);
  });

  it("keep the agreed terms and the names in Latin letters as the data writes them", () => {
    const text = player.body.textContent ?? "";
    expect(text).toContain(moses.name);
    expect(text).toContain(data.clubs.find((c) => c.code === moses.club)!.name);
    for (const term of ["PIR", "PTS", "REB", "AST", "EuroLeague"]) expect(text, term).toContain(term);
    expect(text).not.toMatch(/Ευρωλίγκα/);
  });

  it("write numbers with a decimal comma and dates with Greek day and month names", async () => {
    const text = player.querySelector("main")?.textContent ?? "";
    expect(text).toMatch(/\d,\d/);
    expect(text).not.toMatch(ENGLISH_DECIMAL);
    const { givenNumber, numberText } = await import("@/lib/minus");
    expect([givenNumber(50.4), givenNumber(50), givenNumber(-7.25)]).toEqual(["50,4", "50", "−7,25"]);
    const format = await import("@/lib/format-language");
    expect([numberText(-2.75, 1), numberText(15431.5, 1), format.percentText(45), format.groupedText(15431)]).toEqual(["−2,8", "15.431,5", "45%", "15.431"]);
    expect(format.dayText("2026-12-10T19:00:00Z", undefined, "UTC")).toBe("Πέμ 10 Δεκ");
    expect(format.longDateText("2027-01-05T12:00:00Z", undefined, "UTC")).toBe("5 Ιανουαρίου 2027");
    // A month on its own is in the nominative; inside a sentence ("αρχές Μαρτίου") in the genitive.
    expect([0, 4, 11].map((m) => format.monthName(m))).toEqual(["Ιανουάριος", "Μάιος", "Δεκέμβριος"]);
    expect([0, 2, 8, 11].map((m) => format.monthInSentence(m))).toEqual(["Ιανουαρίου", "Μαρτίου", "Σεπτεμβρίου", "Δεκεμβρίου"]);
    expect([format.monthName(4, "es"), format.monthInSentence(4, "sr")]).toEqual(["mayo", "maja"]);
  });

  it("write the season in the header with the start year in full", async () => {
    const { seasonChip } = await import("@/lib/season");
    expect(seasonChip("E2026")).toBe("2026/27");
    expect(player.querySelector("header .season")?.textContent).toContain("Σεζόν 2026/27");
  });

  it("write a place in the standings as a Greek ordinal, feminine as «θέση» is", async () => {
    const format = await import("@/lib/format-language");
    expect([1, 3, 16].map((n) => format.ordinalText(n))).toEqual(["1η", "3η", "16η"]);
    expect([format.ordinalText(3, "es"), format.ordinalText(3, "sr")]).toEqual(["3.º", "3."]);
    const { t } = await import("@/lib/text");
    expect(t("meta.club.descriptionPlace", { club: "Barcelona", place: format.ordinalText(3), record: "10 νίκες και 5 ήττες" })).toMatch(
      /^Barcelona: 3η θέση στη βαθμολογία της EuroLeague, 10 νίκες και 5 ήττες\. /,
    );
    // A rank in a league table is "#3", never a place ("θέση").
    expect([format.rankText(3), format.rankText(3, "en"), format.rankText(3, "es"), format.rankText(3, "sr")]).toEqual(["#3", "3rd", "3.º", "3."]);
    const { clubPageProps } = await import("@/lib/club-page");
    const page = clubPageProps(data, "BAR", () => null)!;
    expect(JSON.stringify(page)).toMatch(/ · #\d+ από \d+/);
    expect(JSON.stringify(page)).not.toMatch(/ · \d+η από /);
    expect(JSON.stringify(page)).toMatch(/Καθαρός δείκτης [+−]?\d+,\d · #\d+ από \d+/);
  });

  it("name a day inside a sentence with the month in the genitive, short months only in compact cells", async () => {
    const format = await import("@/lib/format-language");
    expect(format.sentenceDayText("2026-11-22", false)).toBe("22 Νοεμβρίου");
    expect(format.sentenceDayText("2026-12-07", true)).toBe("7 Δεκεμβρίου 2026");
    expect(format.calendarDayText("2026-12-07", true)).toBe("7 Δεκ 2026");
    expect(format.sentenceMomentText("2026-12-07T09:18:00Z", true, undefined, "Europe/Berlin")).toBe("7 Δεκεμβρίου 2026 στις 10:18");
    expect(format.sentenceMomentText("2026-12-07T11:23:00Z", false, undefined, "Europe/Berlin")).toBe("7 Δεκεμβρίου στις 12:23");
    const { updatedText } = await import("@/lib/match-page");
    const { t } = await import("@/lib/text");
    expect(t("injuries.updated", { ago: updatedText("2026-12-07T09:18:00Z", "Europe/Berlin")! })).toBe("Ενημέρωση: 7 Δεκεμβρίου 2026 στις 10:18 (CET).");
    expect(t("news.lastChecked", { time: format.sentenceMomentText("2026-12-07T11:23:00Z", false, undefined, "Europe/Berlin") })).toBe(
      "Τελευταίος έλεγχος: 7 Δεκεμβρίου στις 12:23.",
    );
    expect(t("prices.asOf", { day: format.sentenceDayText("2026-12-04", true) })).toBe("Τιμές στις 4 Δεκεμβρίου 2026");
    const { injuriesMeta, roundMeta } = await import("@/lib/page-meta");
    const updated = structuredClone(data);
    updated.injuries.updated_at = "2026-12-07T10:00:00Z";
    expect(injuriesMeta(updated).description).toMatch(/ Ενημέρωση: 7 Δεκεμβρίου 2026\.$/);
    const round = structuredClone(data);
    round.roundPreview.games = round.roundPreview.games.slice(0, 2).map((g, i) => ({ ...g, date: i === 0 ? "2026-12-10T17:45:00Z" : "2026-12-11T19:45:00Z" }));
    expect(roundMeta(round).description).toContain("10–11 Δεκεμβρίου 2026:");
    const { leftClubLine } = await import("@/lib/player-next-games");
    // The first of a month is "την 1η", every other day "στις 7"; after "μεταξύ", "1ης".
    expect(
      t("note.back.lengthBetween", { length: "4 εβδομάδες", since: "21 Ιανουαρίου", first: "1 Φεβρουαρίου", last: "1 Μαρτίου 2027", after: "" }),
    ).toBe("Εκτός για 4 εβδομάδες από τις 21 Ιανουαρίου: επιστροφή μεταξύ 1ης Φεβρουαρίου και 1ης Μαρτίου 2027.");
    expect(t("note.back.between", { first: "Φεβρουαρίου", last: "Μαρτίου 2027", after: "" })).toBe("Αναμένεται να επιστρέψει μεταξύ Φεβρουαρίου και Μαρτίου 2027.");
    expect(leftClubLine("Efes", "2026-12-01")).toBe("Αποχώρησε από την Efes την 1η Δεκεμβρίου 2026, οπότε δεν έχει επόμενους αγώνες.");
    expect(leftClubLine("Efes", "2026-12-11")).toBe("Αποχώρησε από την Efes στις 11 Δεκεμβρίου 2026, οπότε δεν έχει επόμενους αγώνες.");
    expect(t("prices.asOf", { day: format.sentenceDayText("2026-12-01", true) })).toBe("Τιμές την 1η Δεκεμβρίου 2026");
    expect(t("note.back.lengthAround", { length: "2 εβδομάδες", since: "1 Νοεμβρίου", first: "1 Δεκεμβρίου", after: "" })).toBe(
      "Εκτός για 2 εβδομάδες από την 1η Νοεμβρίου: επιστροφή γύρω στην 1η Δεκεμβρίου.",
    );
    expect(t("note.back.lengthBy", { length: "2 εβδομάδες", since: "21 Νοεμβρίου", last: "1 Δεκεμβρίου" })).toBe(
      "Εκτός για 2 εβδομάδες από τις 21 Νοεμβρίου: επιστροφή έως την 1η Δεκεμβρίου.",
    );
  });

  it("name a club in a sentence with the article Greek gives it: feminine, but masculine for Olympiacos, Panathinaikos and Crvena Zvezda", async () => {
    const { clubInSentence } = await import("@/lib/club-in-sentence");
    const { t } = await import("@/lib/text");
    expect([clubInSentence("Real Madrid"), clubInSentence("Olympiacos", true)]).toEqual(["Real Madrid", "Olympiacos"]);
    expect(t("game.vs", { club: clubInSentence("Barcelona") })).toBe("εναντίον της Barcelona");
    expect(t("game.vs", { club: clubInSentence("Olympiacos") })).toBe("εναντίον του Olympiacos");
    expect(t("game.at", { club: clubInSentence("Panathinaikos") })).toBe("στην έδρα του Panathinaikos");
    expect(t("game.at", { club: clubInSentence("Virtus") })).toBe("στην έδρα της Virtus");
    expect(t("box.title", { club: clubInSentence("Crvena Zvezda Meridianbet Belgrade") })).toBe("Στατιστικά του Crvena Zvezda Meridianbet Belgrade");
    expect(t("standings.lead", { team: clubInSentence("Olympiacos Piraeus", true), wins: 10, losses: 2 })).toBe("Ο Olympiacos Piraeus προηγείται με 10–2");
    expect(t("standings.lead", { team: clubInSentence("Real Madrid", true), wins: 10, losses: 2 })).toBe("Η Real Madrid προηγείται με 10–2");
    expect(t("club.nextHome", { club: clubInSentence("Panathinaikos"), time: "Πέμ 20:30" })).toBe("Επόμενος: με τον Panathinaikos εντός έδρας, Πέμ 20:30");
    expect(t("meta.player.left", { club: clubInSentence("Olympiacos Piraeus") })).toBe("αποχώρησε από τον Olympiacos Piraeus");
    expect(t("match.cmp.scores", { club: clubInSentence("Olympiacos"), points: "85,0" })).toBe(" · ο Olympiacos πετυχαίνει 85,0");
    expect(t("match.cmp.scores", { club: clubInSentence("Monaco"), points: "85,0" })).toBe(" · η Monaco πετυχαίνει 85,0");
    // A word that only starts like a masculine club, and a club code, keep their article.
    expect(t("game.vs", { club: "Olympiacosy" })).toBe("εναντίον της Olympiacosy");
    expect(t("players.nextHome", { club: "OLY", day: "Πέμ" })).toBe("vs OLY · Πέμ");
    const { leftClubLine } = await import("@/lib/player-next-games");
    expect(leftClubLine("Olympiacos", "2026-12-01")).toMatch(/^Αποχώρησε από τον Olympiacos την 1η Δεκεμβρίου /);
    const { standingsCardProps } = await import("@/lib/standings");
    expect(standingsCardProps(data, () => null).summary).toMatch(/^(Η|Ο) \S.* προηγείται με \d/);
  });

  it("count one game, one club and one missed game in the singular", async () => {
    const { t } = await import("@/lib/text");
    expect([t("player.kpi.highest", { count: 1 }), t("player.kpi.lowest", { count: 10 })]).toEqual(["Υψηλότερη (τελευταία αγωνιστική)", "Χαμηλότερη (τελευταίες 10 αγωνιστικές)"]);
    expect([t("preview.games", { count: 1 }), t("preview.games", { count: 9 })]).toEqual(["1 αγώνας", "9 αγώνες"]);
    expect(t("roundPreview.listedAt", { players: 2, count: 1 })).toBe("2 στη λίστα, από 1 ομάδα");
    expect(t("roundPreview.listedAt", { players: 30, count: 12 })).toBe("30 στη λίστα, από 12 ομάδες");
    expect([0, 1, 3].map((n) => t("mates.option", { name: "Doe", missed: n, count: n }))).toEqual(["Doe (0 αγώνες εκτός)", "Doe (1 αγώνας εκτός)", "Doe (3 αγώνες εκτός)"]);
    // A count of games after "σε" or "έχει χάσει" is in the accusative.
    expect(t("match.vs.one", { name: "Doe", points: "12,0", games: t("games.object", { count: 1 }) })).toBe("Doe 12,0 fantasy πόντοι σε 1 αγώνα");
    expect(t("match.h2hSummary", { club: "Monaco", won: 3, lost: 2, games: t("games.object", { count: 5 }) })).toBe("Monaco 3–2 σε 5 αγώνες");
    const { pickedLine } = await import("@/lib/teammates");
    expect(pickedLine({ missed: 1, hasRow: true } as Parameters<typeof pickedLine>[0])).toMatch(/^έχει χάσει 1 αγώνα λόγω /);
    expect([1, 2].map((count) => t("mates.excluded", { count }))).toEqual([
      "1 αγώνας δεν μετρά: ελλιπής καταγραφή φάση προς φάση.",
      "2 αγώνες δεν μετρούν: ελλιπής καταγραφή φάση προς φάση.",
    ]);
    expect([1, 5].map((count) => t("changes.minutesAgo", { count }))).toEqual(["πριν από 1 λεπτό", "πριν από 5 λεπτά"]);
    expect([1, 3].map((count) => t("changes.hoursAgo", { count }))).toEqual(["πριν από 1 ώρα", "πριν από 3 ώρες"]);
    expect([1, 5].map((count) => t("club.formSummary", { wins: "1 νίκη", losses: "0 ήττες", count }))).toEqual([
      "1 νίκη, 0 ήττες στον τελευταίο αγώνα",
      "1 νίκη, 0 ήττες στους τελευταίους 5",
    ]);
    expect([1, 3].map((count) => t("match.fantasy.allOut", { count }))).toEqual(["Εκτός ο μοναδικός παίκτης", "Εκτός και οι 3 παίκτες"]);
    const { formBefore } = await import("@/components/MatchHeader");
    expect([formBefore(1), formBefore(5)]).toEqual(["Ο τελευταίος αγώνας πριν από αυτόν", "Τελευταίοι 5 πριν από αυτόν τον αγώνα"]);
    expect([1, 5].map((count) => t("club.lastN", { count }))).toEqual(["τελευταίος αγώνας", "τελευταίοι 5"]);
    expect([1, 9].map((count) => t("preview.gamesFirst", { count, time: "Πέμ 19:45" }))).toEqual([
      "1 αγώνας · τζάμπολ Πέμ 19:45",
      "9 αγώνες · πρώτο τζάμπολ Πέμ 19:45",
    ]);
    expect([1, 7].map((played) => t("pastRound.played", { played, count: 10 }))).toEqual(["Αγώνες που έχουν γίνει: 1 από 10", "Αγώνες που έχουν γίνει: 7 από 10"]);
  });

  it("agree «εύστοχο» with the made shots", async () => {
    const { shotSummary } = await import("@/lib/shot-map");
    const shots = (made: number, three: boolean) => Array.from({ length: made }, () => ({ made: true, three }));
    expect(shotSummary([...shots(1, true), { made: false, three: false }])).toBe("2 σουτ · 1 εύστοχο · 50% · 3 πόντοι");
    expect(shotSummary(shots(2, false))).toBe("2 σουτ · 2 εύστοχα · 100% · 4 πόντοι");
  });

  it("start a status's meaning after the colon in lower case", async () => {
    const { ABOUT_NOTES } = await import("@/lib/about-notes");
    const sentences = ABOUT_NOTES.find((n) => n.id === "injury-statuses")!.sentences;
    expect(sentences.length).toBeGreaterThan(3);
    for (const s of sentences) expect(s).toMatch(/: \p{Ll}/u);
  });

  it("give each column's hover bubble its full name once, and only the glossary sentences that add to it", async () => {
    const { COLUMNS, columnHelp } = await import("@/lib/all-players");
    const help = (key: string) => columnHelp(COLUMNS.find((c) => c.key === key)!);
    expect(help("pos")).toBe("G γκαρντ, F φόργουορντ, C σέντερ. Είναι η θέση του στο fantasy, όταν το fantasy τού έχει ορίσει θέση.");
    expect(help("gp")).toBe("Αγώνες");
    // A sentence start keeps its accent in upper case, and a glossary line that says the name again goes.
    expect(help("ts")).toMatch(/^Πραγματικό ποσοστό ευστοχίας\. Ένας αριθμός /);
    expect([help("p2"), help("p3"), help("ftp")]).toEqual(["Ποσοστό εύστοχων διπόντων", "Ποσοστό εύστοχων τριπόντων", "Ποσοστό εύστοχων βολών"]);
    const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    for (const column of COLUMNS) {
      if (column.title === undefined) continue;
      const added = columnHelp(column)!.slice(column.title.length).split(/(?<=\.)\s+/).filter((s) => plain(s) !== "");
      for (const sentence of added) {
        expect(plain(column.title), column.key).not.toContain(plain(sentence));
        expect(plain(column.title), column.key).not.toContain(plain(sentence.split(":")[0]));
      }
    }
  });

  it("keep the news strip's header on one line on a 390px phone: its link stays as short as English's", () => {
    expect(EL["news.allChanges"].length).toBeLessThanOrEqual(EN["news.allChanges"].length);
  });

  it("keep a finished round's description within the 160 characters a search result shows", async () => {
    const { t } = await import("@/lib/text");
    expect(t("meta.past.description", { round: 34 }).length).toBeLessThanOrEqual(160);
  });

  it("write countries and cities in Greek, arenas and unknown places as the data writes them", async () => {
    const { placeName } = await import("@/lib/place-names");
    expect(["France", "Serbia", "United States of America", "Belgrade", "Munich", "Piraeus", "Atlantis"].map((name) => placeName(name))).toEqual([
      "Γαλλία", "Σερβία", "ΗΠΑ", "Βελιγράδι", "Μόναχο", "Πειραιάς", "Atlantis",
    ]);
    expect(placeName("France", "en")).toBe("France");
    const { clubPageProps } = await import("@/lib/club-page");
    const barcelona = clubPageProps(data, "BAR", () => null)!.header;
    expect(barcelona.place).toBe("Βαρκελώνη, Ισπανία");
    expect(barcelona.arena).toBe(data.clubPages.clubs.BAR.arena);
  });

  it("name a player's injury in his description with the Greek list's words, never the source's English", async () => {
    const { playerMeta } = await import("@/lib/page-meta");
    const player = data.players.find((p) => p.slug === "alberto-abalde")!;
    const withReason = (reason: NoteParts["reason"], type: string) => {
      const copy = structuredClone(data);
      const entry = copy.injuries.entries.find((e) => e.player_code === player.code)!;
      Object.assign(entry, { status: "out", injury_type: type, note_parts: { ...entry.note_parts, reason } });
      return playerMeta(copy, player.slug)!.description;
    };
    expect(withReason({ kind: "part", part: "knee" }, "Knee")).toContain(": εκτός (γόνατο).");
    expect(withReason({ kind: "named", injury: "meniscus" }, "Meniscus injury")).toContain(": εκτός (τραυματισμός στον μηνίσκο).");
    expect(withReason({ kind: "written", text: "Calf strain" }, "Calf strain")).toContain(": εκτός (θλάση στη γάμπα).");
    const written = withReason({ kind: "written", text: "Sore toe after a dunk" }, "Sore toe after a dunk");
    expect(written).toContain(": εκτός.");
    expect(written).not.toMatch(/sore|dunk|εκτός \(/i);
    expect(playerMeta(data, "alberto-abalde")!.description).toMatch(/^Alberto Abalde \(Real Madrid, φόργουορντ\): εκτός \(δάχτυλο ποδιού\)\. /);
  });

  it("write injury notes in Greek from the same parts as English, the owner's and the source's words as written", async () => {
    const { noteText } = await import("@/lib/injury-note");
    expect(Object.fromEntries(NOTE_CASES.map((c) => [c.name, noteText(c.parts as NoteParts)]))).toEqual(EL_NOTES);
  });

  it("say a span of months with «ή», and the parts of a month in the genitive", async () => {
    const { noteText } = await import("@/lib/injury-note");
    const base = NOTE_CASES.find((c) => c.name === "not before a month")!.parts as NoteParts;
    const period = (from: number, to: number, year: number) => ({ from: { part: null, month: from, year }, to: { part: null, month: to, year } });
    expect(noteText({ ...base, return: { ...base.return!, period: period(1, 2, 2027) } })).toBe(
      "Εκτός για την αγωνιστική 16. Δεν αναμένεται να επιστρέψει νωρίτερα του Ιανουαρίου ή Φεβρουαρίου 2027.",
    );
    const mid = (month: number) => ({ part: "mid" as const, month, year: 2027 });
    expect(noteText({ ...base, return: { ...base.return!, period: { from: mid(2), to: null } } })).toBe(
      "Εκτός για την αγωνιστική 16. Δεν αναμένεται να επιστρέψει πριν από τα μέσα Φεβρουαρίου 2027.",
    );
    expect(noteText({ ...base, return: { ...base.return!, at_least: false, period: { from: mid(2), to: mid(3) } } })).toBe(
      "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει μεταξύ μέσων Φεβρουαρίου και μέσων Μαρτίου 2027.",
    );
    const part = (p: "early" | "mid" | "late" | "end", month: number, year = 2027) => ({ part: p, month, year });
    expect(noteText({ ...base, return: { ...base.return!, at_least: false, period: { from: part("early", 2), to: part("late", 3) } } })).toBe(
      "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει μεταξύ αρχών Φεβρουαρίου και τελών Μαρτίου 2027.",
    );
    // "Not before" a span of month parts: each part after "πριν από" with its article.
    expect(noteText({ ...base, return: { ...base.return!, period: { from: mid(2), to: part("late", 3) } } })).toBe(
      "Εκτός για την αγωνιστική 16. Δεν αναμένεται να επιστρέψει πριν από τα μέσα Φεβρουαρίου ή τα τέλη Μαρτίου 2027.",
    );
    expect(noteText({ ...base, return: { ...base.return!, period: { from: part("end", 12, 2026), to: part("early", 1) } } })).toBe(
      "Εκτός για την αγωνιστική 16. Δεν αναμένεται να επιστρέψει πριν από το τέλος Δεκεμβρίου 2026 ή τις αρχές Ιανουαρίου 2027.",
    );
    // A whole month beside a part of one takes the accusative with its article.
    const whole = (month: number) => ({ part: null, month, year: 2027 });
    expect(noteText({ ...base, return: { ...base.return!, period: { from: whole(2), to: mid(3) } } })).toBe(
      "Εκτός για την αγωνιστική 16. Δεν αναμένεται να επιστρέψει πριν από τον Φεβρουάριο ή τα μέσα Μαρτίου 2027.",
    );
    expect(noteText({ ...base, return: { ...base.return!, period: { from: part("late", 4), to: whole(5) } } })).toBe(
      "Εκτός για την αγωνιστική 16. Δεν αναμένεται να επιστρέψει πριν από τα τέλη Απριλίου ή τον Μάιο 2027.",
    );
  });

  it("name each part of a mixed round list, and the rounds an award was won in", async () => {
    const { noteText, appliesText } = await import("@/lib/injury-note");
    const base = NOTE_CASES.find((c) => c.name === "a run of rounds")!.parts as NoteParts;
    expect(noteText({ ...base, rounds: [16, 17, 18, 20] })).toBe("Εκτός για τις αγωνιστικές 16–18 και 20.");
    expect(noteText({ ...base, rounds: [10, 12, 13, 16] })).toBe("Εκτός για τις αγωνιστικές 10, 12–13 και 16.");
    expect(appliesText({ kind: "expected", round: 16 })).toBe("Αναμένεται στην αγωνιστική 16");
    const { awardsCardProps } = await import("@/lib/round-awards");
    const chip = (rounds: number[]) =>
      awardsCardProps({ value_min_minutes: 10, rounds: rounds.map((round) => ({ round, awards: [{ key: "mvp" as const, winners: ["P1"], value: 30 }] })) }, "P1", "Doe", "2026-27").won[0]
        .chip;
    expect([chip([6]), chip([6, 12, 18])]).toEqual(["1× · αγωνιστική 6", "3× · αγωνιστικές 6, 12 και 18"]);
  });

  it("write the source's own injury wording in Greek when the reviewed list has it", async () => {
    const { translatedPhrase } = await import("@/lib/injury-phrases-sr");
    expect(Object.keys(INJURY_PHRASES_EL).sort()).toEqual(Object.keys(INJURY_PHRASES_SR).sort());
    for (const phrase of Object.values(INJURY_PHRASES_EL)) {
      expect(phrase).toBe(phrase.trim());
      expect(phrase).not.toMatch(/\.$|[A-Za-z]/);
    }
    expect(translatedPhrase("  Knee   DISCOMFORT. ", "el")).toBe("ενόχληση στο γόνατο");
    expect(translatedPhrase("Left ankle sprain", "el")).toBe("διάστρεμμα στον αριστερό αστράγαλο");
    expect(translatedPhrase("Sore toe after a dunk", "el")).toBeNull();
  });
});

/** Each case of tests/fixtures/injury-notes.json (the export's English notes) as the Greek pages write it. */
const EL_NOTES: Record<string, string> = {
  "body part from the source's words": "Τραυματισμός στον αστράγαλο. Εκτός για την αγωνιστική 16.",
  "injury with no body part": "Τραυματισμός. Εκτός για την αγωνιστική 16.",
  "body part as the source's injury field": "Γόνατο. Αμφίβολος για την αγωνιστική 16.",
  "our label for a named injury": "Ρήξη χιαστού συνδέσμου. Εκτός για την αγωνιστική 16.",
  "the source's own wording": "Plantar fasciitis. Εκτός για την αγωνιστική 16.",
  "illness": "Ασθένεια. Απόφαση της τελευταίας στιγμής για την αγωνιστική 15.",
  "coach's decision": "Επιλογή του προπονητή. Αναμένεται να παίξει την αγωνιστική 15.",
  "personal reasons": "Προσωπικοί λόγοι. Εκτός για την αγωνιστική 16.",
  "family reasons": "Οικογενειακοί λόγοι. Αμφίβολος για την αγωνιστική 16.",
  "rest": "Ξεκούραση. Εκτός για την αγωνιστική 16.",
  "suspension": "Τιμωρία. Εκτός για τις αγωνιστικές 16–17.",
  "no reason, out": "Εκτός για την αγωνιστική 16.",
  "no reason, on the report": "Στη λίστα τραυματιών για την αγωνιστική 16. Χωρίς περισσότερες λεπτομέρειες.",
  "no reason, on the report with a comment": "Στη λίστα τραυματιών για την αγωνιστική 16.",
  "not in the squad": "Εκτός αποστολής στην αγωνιστική 15. Δεν αναφέρθηκε ο λόγος.",
  "a run of rounds": "Εκτός για τις αγωνιστικές 16–18.",
  "rounds broken by a moved game": "Εκτός για τις αγωνιστικές 16–22, 24 και 23.",
  "two rounds": "Αμφίβολος για τις αγωνιστικές 16 και 18.",
  "open-ended with no return": "Τραυματισμός στον αχίλλειο τένοντα. Εκτός χωρίς ημερομηνία επιστροφής.",
  "open-ended with a return": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει στην αγωνιστική 18.",
  "fantasy game's Out": "Τραυματισμός στη γάμπα. Εκτός για την αγωνιστική 16. Το fantasy τον έχει εκτός.",
  "season over": "Τραυματισμός στο γόνατο. Εκτός για το υπόλοιπο της σεζόν.",
  "season over while doubtful": "Αμφίβολος για την αγωνιστική 16. Εκτός για το υπόλοιπο της σεζόν.",
  "owner's note": "Rested after a long trip. Αναμένεται να επιστρέψει στις 7 Δεκεμβρίου. Το fantasy τον έχει εκτός.",
  "owner's note, season over": "Surgery on Monday. Εκτός για το υπόλοιπο της σεζόν.",
  "return day": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει στις 7 Δεκεμβρίου.",
  "return day next year": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει στις 2 Ιανουαρίου 2027.",
  "return day in September": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει στις 5 Σεπτεμβρίου 2027.",
  "return round": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει στην αγωνιστική 18.",
  "return round the status is for": "Αμφίβολος για την αγωνιστική 16.",
  "return rounds": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει στις αγωνιστικές 19–21.",
  "return round at the earliest": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει στην αγωνιστική 21 το νωρίτερο.",
  "late in a month": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει στα τέλη Ιανουαρίου 2027.",
  "end of a month": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει στο τέλος Απριλίου 2027.",
  "between two parts of months": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει μεταξύ μέσων Φεβρουαρίου και μέσων Μαρτίου 2027.",
  "between months of two years": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει μεταξύ Δεκεμβρίου 2026 και αρχών Ιανουαρίου 2027.",
  "not before a month": "Εκτός για την αγωνιστική 16. Δεν αναμένεται να επιστρέψει νωρίτερα του Φεβρουαρίου 2027.",
  "a month after the last game": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει εντός Ιουνίου 2027, μετά τον τελευταίο αγώνα της ομάδας του.",
  "a length with a range of days":
    "Εκτός για την αγωνιστική 16. Εκτός για 2–3 εβδομάδες από τις 26 Νοεμβρίου: επιστροφή μεταξύ 10 Δεκεμβρίου και 17 Δεκεμβρίου.",
  "about a length": "Εκτός για την αγωνιστική 16. Εκτός για περίπου 1 μήνα από τις 2 Δεκεμβρίου: επιστροφή γύρω στις 2 Ιανουαρίου 2027.",
  "up to a length": "Εκτός για την αγωνιστική 16. Εκτός για το πολύ 3 μήνες από τις 6 Νοεμβρίου: επιστροφή έως τις 6 Φεβρουαρίου 2027.",
  "a length after the last game":
    "Εκτός για την αγωνιστική 16. Εκτός για 6 μήνες από τις 8 Δεκεμβρίου: επιστροφή γύρω στις 8 Ιουνίου 2027, μετά τον τελευταίο αγώνα της ομάδας του.",
  "a length with no day to count from": "Εκτός για την αγωνιστική 16. Εκτός για αρκετούς μήνες.",
  "a single day of length": "Απόφαση της τελευταίας στιγμής για την αγωνιστική 16. Εκτός για 1 ημέρα.",
  "return day after the last game": "Εκτός για την αγωνιστική 16. Αναμένεται να επιστρέψει στις 5 Ιουλίου 2027, μετά τον τελευταίο αγώνα της ομάδας του.",
};

describe("the English build", () => {
  it("is unchanged: lang=en, plain addresses, English words", async () => {
    vi.resetModules();
    const Layout = (await import("@/app/(site)/layout")).default as ComponentType<{ children: ReactNode }>;
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(createElement(Layout, null, null)), "text/html");
    expect(doc.documentElement.getAttribute("lang")).toBe("en");
    const links = [...doc.querySelectorAll("a[href^='/']")].filter((a) => !a.closest(".langmenu")).map((a) => a.getAttribute("href")!);
    expect(links.filter((href) => href.startsWith("/el/"))).toEqual([]);
    expect(doc.querySelector("footer")?.textContent).toContain(EN["footer.legal"]);
  });
});
