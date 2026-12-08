import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement, isValidElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { moveLanguageBuild } from "@/lib/language-build";
import { dataTerms, keepsTerm, NEVER_TRANSLATED } from "@/lib/never-translate";
import { readSiteData, type NoteParts } from "@/lib/site-data";
import { EN } from "@/lib/text-en";
import { ENGLISH_LABELS, SAME_AS_ENGLISH, SR } from "@/lib/text-sr";
import NOTE_CASES from "./fixtures/injury-notes.json";

vi.mock("next/navigation", () => ({ usePathname: () => "/injuries/", notFound: () => { throw new Error("not found"); } }));

type Entry = string | Record<string, string>;
const forms = (entry: Entry) => (typeof entry === "string" ? [entry] : Object.values(entry));
const holes = (entry: Entry) => new Set(forms(entry).flatMap((text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1])));
const keys = Object.keys(EN) as (keyof typeof EN)[];
const en = (key: keyof typeof EN) => EN[key] as Entry;
const sr = (key: keyof typeof EN) => SR[key] as Entry;

// ---------------------------------------------------------------------------------------------------
// The Serbian list: every English entry, in Serbian (Latin script, Serbian wording), with the same
// placeholders, Serbian plural forms and the agreed terms kept.

/** A decimal point as English writes it ("50.4"); Serbian writes "50,4" and groups thousands with a dot ("1.004"). */
const ENGLISH_DECIMAL = /(?<![\d.])\d+\.(\d{1,2}|\d{4,})(?![\d.])/;

/** Words Serbian spells as English does. */
const SERBIAN_TOO = new Set(["Status", "Starter", "Start", "Plus", "minus", "Tendinitis"]);

describe("the Serbian text list", () => {
  it("has every English entry and nothing else", () => {
    expect(Object.keys(SR).sort()).toEqual([...keys].sort());
  });

  it("fills the same placeholders as English", () => {
    const wrong = keys.filter((key) => [...holes(en(key))].sort().join() !== [...holes(sr(key))].sort().join());
    expect(wrong).toEqual([]);
  });

  it("gives Serbian's three plural forms, and only where English counts", () => {
    const plural = keys.filter((key) => typeof sr(key) !== "string");
    expect(plural.length).toBeGreaterThan(40);
    for (const key of plural) {
      expect(Object.keys(sr(key)).sort(), key).toEqual(["few", "one", "other"]);
      expect(typeof en(key) !== "string" || holes(en(key)).has("count"), key).toBe(true);
    }
    expect(new Intl.PluralRules("sr-Latn-RS").resolvedOptions().pluralCategories.sort()).toEqual(["few", "one", "other"]);
  });

  it("is written in Latin script, never Cyrillic", () => {
    expect(keys.filter((key) => forms(sr(key)).some((text) => /\p{Script=Cyrillic}/u.test(text)))).toEqual([]);
  });

  it("keeps every agreed term the English entry has", () => {
    const lost = keys.flatMap((key) =>
      NEVER_TRANSLATED.filter((term) => forms(en(key)).some((text) => keepsTerm(text, term)) && !forms(sr(key)).every((text) => keepsTerm(text, term))).map(
        (term) => `${key}: ${term}`,
      ),
    );
    expect(lost).toEqual([]);
  });

  it("uses Serbian, not Croatian or ijekavian, words", () => {
    // Croatian words with a different Serbian one, and ijekavian forms of words the site uses.
    const croatian = /\b(tjed\p{L}*|cijen\p{L}*|vrijem\p{L}*|prije|poslije|mjest\p{L}*|tisuć\p{L}*|ozljed\p{L}*|obran\p{L}*|momčad\p{L}*|bodov\p{L}*|točk\p{L}*|tko|kava|kavom|postot\p{L}*|izbornik\p{L}*|povijest\p{L}*|sudac|igrač[ae]? sezone|lijev\p{L}*|desn\p{L}* strani|uvijek|vidjeti|bilježi\p{L}*)\b/iu;
    expect(keys.flatMap((key) => forms(sr(key)).filter((text) => croatian.test(text)).map((text) => `${key}: ${text}`))).toEqual([]);
  });

  it("differs from English except where the entry is only placeholders, signs and agreed short forms", () => {
    const same = keys.filter((key) => JSON.stringify(en(key)) === JSON.stringify(sr(key)));
    expect(same.sort()).toEqual([...SAME_AS_ENGLISH].sort());
    // What stays the same holds no English word: only placeholders, numbers, signs and short forms.
    for (const key of SAME_AS_ENGLISH.filter((k) => !ENGLISH_LABELS.includes(k))) {
      const words = forms(sr(key)).join(" ").replace(/\{\w+\}/g, " ").match(/\p{L}+/gu) ?? [];
      expect(words.filter((w) => w.length > 4 && !SERBIAN_TOO.has(w) && !NEVER_TRANSLATED.some((term) => term.includes(w))), key).toEqual([]);
    }
  });

  it("keeps in English only short labels: table and column headers and the Buy me a coffee button, never a sentence", () => {
    expect(ENGLISH_LABELS.length).toBeGreaterThan(100);
    for (const key of ENGLISH_LABELS) {
      const text = forms(sr(key)).join(" ").replace(/\{\w+\}/g, "");
      expect(text.length <= 30 && !/[!?:;]\s*$|\p{Ll}[.!?]\s+\p{Lu}\p{Ll}/u.test(text), `${key}: ${text}`).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------------------------------
// The Serbian build: every page, in Serbian, under /sr/.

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

/** Loads `ROUTES` and the site layout as the Serbian build does, with `list` as the Serbian list. */
async function serbianBuild(list: "marked" | "real") {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SITE_LANG", "sr");
  if (list === "marked") {
    const { markedList } = await import("@/lib/text-guard");
    const mark = async (original: () => Promise<{ SR: Record<string, unknown> }>) => ({ ...(await original()), SR: markedList((await original()).SR) });
    vi.doMock("@/lib/text-sr.ts", mark);
    vi.doMock("@/lib/text-sr", mark);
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
  vi.doUnmock("@/lib/text-sr.ts");
  vi.doUnmock("@/lib/text-sr");
  vi.unstubAllEnvs();
  vi.resetModules();
}

describe("every Serbian page takes its words from the Serbian list (the guard against new English)", () => {
  let build: Awaited<ReturnType<typeof serbianBuild>>;
  beforeAll(async () => {
    build = await serbianBuild("marked");
  }, 120_000);
  afterAll(restore);

  it("leaves nothing unlisted in the header, footer and dashboard", async () => {
    const page = await html(createElement(build.Layout, null, await build.routes["/"].default(props())));
    const doc = new DOMParser().parseFromString(page, "text/html");
    expect(doc.querySelector("header")?.textContent).toContain("⟦EuroLeague pregled⟧");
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

describe("the comparison page with players chosen, in Serbian", () => {
  let build: Awaited<ReturnType<typeof serbianBuild>>;
  beforeAll(async () => {
    build = await serbianBuild("marked");
  }, 120_000);
  afterAll(restore);

  it("reads the table and chart notes from the Serbian list, with no other English", async () => {
    const { FOUR, renderCompare } = await import("./compare-helpers");
    const view = renderCompare({ players: FOUR });
    const feet = [...view.container.querySelectorAll("p.foot")].map((p) => p.textContent ?? "");
    for (const note of [SR["compare.tableNote"], SR["compare.chartNote"]]) expect(feet.some((f) => f.includes(note))).toBe(true);
    const found = build.guard.leftovers(view.container, fromData).filter((l) => !/Login|Sasha|Moses|Nadir|Aliou/.test(l));
    expect(found).toEqual([]);
  });
});

describe("the Serbian pages", () => {
  let build: Awaited<ReturnType<typeof serbianBuild>>;
  let player: Document;
  let playerMeta: Meta;
  const moses = data.players.find((p) => p.slug === "moses-wright")!;
  beforeAll(async () => {
    build = await serbianBuild("real");
    const route = build.routes["/player/[slug]/"];
    playerMeta = await route.generateMetadata!(props({ slug: moses.slug }));
    const body = await html(createElement(build.Layout, null, await route.default(props({ slug: moses.slug }))));
    player = new DOMParser().parseFromString(body, "text/html");
  }, 120_000);
  afterAll(restore);

  it("say lang=sr and read in Serbian", () => {
    expect(player.documentElement.getAttribute("lang")).toBe("sr");
    expect(player.querySelector("footer")?.textContent).toContain(SR["footer.legal"]);
    expect(playerMeta.title).toBe(`${moses.name}: fantasy statistika, cena i forma | Euro Fantasy Hoops`);
  });

  it("link every site page under /sr/, and the data files and images at the plain address", () => {
    const links = [...player.querySelectorAll("a[href^='/']")].map((a) => a.getAttribute("href")!);
    expect(links.length).toBeGreaterThan(20);
    // The language menu links English on purpose.
    // The status changes feed is one English feed for the whole site.
    const outside = links.filter((href) => !href.startsWith("/sr/") && href !== "/news.xml" && !player.querySelector(`.langmenu a[href="${href}"]`));
    expect(outside).toEqual([]);
    expect(player.querySelector('link[type="application/rss+xml"]')?.getAttribute("href")).toBe("/news.xml");
  });

  it("give the canonical address under /sr/", () => {
    expect(playerMeta.alternates?.canonical).toBe(`https://eurofantasyhoops.com/sr/player/${moses.slug}/`);
  });

  it("keep the agreed terms and the names as the data writes them", () => {
    const text = player.body.textContent ?? "";
    expect(text).toContain(moses.name);
    const club = data.clubs.find((c) => c.code === moses.club)!;
    expect(text).toContain(club.name);
    for (const term of ["PIR", "PTS", "REB", "AST", "EuroLeague"]) expect(text, term).toContain(term);
    expect(text).not.toMatch(/\bEvroli/);
  });

  it("write numbers with a decimal comma and dates with Serbian day and month names", async () => {
    const text = player.querySelector("main")?.textContent ?? "";
    expect(text).toMatch(/\d,\d/);
    expect(text).not.toMatch(ENGLISH_DECIMAL);
    const { givenNumber, numberText } = await import("@/lib/minus");
    expect([givenNumber(50.4), givenNumber(50), givenNumber(-7.25)]).toEqual(["50,4", "50", "−7,25"]);
    const format = await import("@/lib/format-language");
    expect([numberText(-2.75, 1), numberText(1234.5, 1), format.percentText(45), format.ordinalText(3)]).toEqual(["−2,8", "1.234,5", "45%", "3."]);
    expect(format.dayText("2026-12-10T19:00:00Z", undefined, "UTC")).toBe("čet 10. dec");
    expect(format.longDateText("2027-01-05T12:00:00Z", undefined, "UTC")).toBe("5. januara 2027.");
    expect([0, 2, 8, 11].map((m) => format.monthInSentence(m))).toEqual(["januara", "marta", "septembra", "decembra"]);
  });

  it("give an Uncertain tag the note's first sentence whole, though a Serbian ordinal ends in a dot", async () => {
    const { firstSentence } = await import("@/lib/injury-note");
    const unknown = NOTE_CASES.find((c) => c.name === "no reason, on the report with a comment")!.parts as NoteParts;
    expect(firstSentence(unknown)).toBe("Na listi povređenih u 16. kolu");
  });

  it("name a day inside a sentence with the full month in the genitive, short months only in compact cells", async () => {
    const format = await import("@/lib/format-language");
    expect(format.sentenceDayText("2026-11-22", false)).toBe("22. novembra");
    expect(format.sentenceDayText("2026-12-07", true)).toBe("7. decembra 2026.");
    expect(format.calendarDayText("2026-12-07", true)).toBe("7. dec 2026.");
    const { injuriesMeta, matchMeta, roundMeta } = await import("@/lib/page-meta");
    const { leftClubLine } = await import("@/lib/player-next-games");
    const copy = () => structuredClone(data);
    const updated = copy();
    updated.injuries.updated_at = "2026-12-07T10:00:00Z";
    expect(injuriesMeta(updated).description).toMatch(/ Ažurirano 7\. decembra 2026\.$/);
    const game = copy();
    game.games[0].date = "2026-12-03T19:00:00Z";
    expect(matchMeta(game, game.games[0].id)!.description).toContain(`, ${game.games[0].round}. EuroLeague kolo, 3. decembra 2026:`);
    const round = copy();
    round.roundPreview.games = round.roundPreview.games.slice(0, 2).map((g, i) => ({ ...g, date: i === 0 ? "2026-12-10T17:45:00Z" : "2026-12-11T19:45:00Z" }));
    expect(roundMeta(round).description).toContain("10–11. decembra 2026:");
    expect(leftClubLine("Efes", "2026-12-01")).toBe("Napustio je klub Efes 1. decembra 2026, pa nema predstojećih utakmica.");
  });

  it("keep a club's name as written after protiv, kod and napustio, so feminine names read right", async () => {
    const { t } = await import("@/lib/text");
    expect(t("game.vs", { club: "Crvena Zvezda" })).toBe("protiv kluba Crvena Zvezda");
    expect(t("game.at", { club: "Barcelona" })).toBe("u gostima kod kluba Barcelona");
    // A club code in a small cell keeps the bare form.
    expect(t("game.vsCode", { club: "CZV" })).toBe("protiv CZV");
    expect(t("game.atCode", { club: "BAR" })).toBe("u gostima kod BAR");
    expect(t("club.nextHome", { club: "Barcelona", time: "čet 20:30" })).toBe("Sledeća: kod kuće protiv kluba Barcelona, čet 20:30");
    expect(t("club.formVs", { club: "Crvena Zvezda", own: 100, theirs: 103 })).toBe("protiv kluba Crvena Zvezda 100–103");
    expect(t("club.formAt", { club: "Barcelona", own: 88, theirs: 80 })).toBe("u gostima kod kluba Barcelona 88–80");
    expect(t("club.nextAway", { club: "Barcelona", time: "čet 20:30" })).toBe("Sledeća: u gostima kod kluba Barcelona, čet 20:30");
    expect(t("club.highlighted", { club: "Barcelona" })).toBe("Istaknut klub: Barcelona");
    const { leftClubLine } = await import("@/lib/player-next-games");
    expect(leftClubLine("Crvena Zvezda", "2026-10-15")).toBe("Napustio je klub Crvena Zvezda 15. oktobra 2026, pa nema predstojećih utakmica.");
    const { playerMeta } = await import("@/lib/page-meta");
    const left = structuredClone(data);
    const player = left.players.find((p) => p.slug === "alberto-abalde")!;
    player.left_club_on = "2026-10-15";
    left.clubs.find((c) => c.code === player.club)!.name = "Barcelona";
    expect(playerMeta(left, player.slug)!.description).toMatch(/^Alberto Abalde \(napustio klub Barcelona, /);
  });

  it("name an injury in the injury report's list for search engines with the Serbian list's words", async () => {
    const { injuriesJsonLd } = await import("@/lib/structured-data");
    const listed = (reason: NoteParts["reason"], type: string) => {
      const copy = structuredClone(data);
      const entry = copy.injuries.entries.find((e) => e.player_code === "003733")!;
      Object.assign(entry, { status: "out", injury_type: type, note_parts: { ...entry.note_parts, reason } });
      const page = injuriesJsonLd(copy) as { mainEntity: { itemListElement: { name: string; description: string }[] } };
      return page.mainEntity.itemListElement.find((item) => item.name === "Alberto Abalde")!.description;
    };
    expect(listed({ kind: "injury", part: "knee" }, "Knee")).toBe("Ne igra (koleno), Real Madrid");
    expect(listed({ kind: "named", injury: "meniscus" }, "Meniscus injury")).toBe("Ne igra (povreda meniskusa), Real Madrid");
    // The source's own words: the reviewed phrase list's Serbian, or no bracket for words it lacks.
    expect(listed({ kind: "written", text: "Calf strain" }, "Calf strain")).toBe("Ne igra (istegnuće lista), Real Madrid");
    expect(listed({ kind: "written", text: "Sore toe after a dunk" }, "Sore toe after a dunk")).toBe("Ne igra, Real Madrid");
  });

  it("write a range with od … do, and the round an entry applies to as a full clause", async () => {
    const { t } = await import("@/lib/text");
    const { roundSpan } = await import("@/lib/compare");
    expect(roundSpan([3, 7, 14])).toBe("od K3 do K14");
    expect(t("roundPreview.gamesSpan", { count: 10, span: t("roundPreview.span", { first: "čet 18:45", last: "pet 20:45" }) })).toBe("10 utakmica · od čet 18:45 do pet 20:45");
    expect(t("injuries.sortLabel", { column: "Player", way: t("sort.aToZ") })).toBe("„Player” (od A do Ž)");
    // The sorted column keeps its English header's capitals, quoted.
    const { sortLabel, PHONE_SORTS } = await import("@/lib/injury-filters");
    expect(sortLabel(PHONE_SORTS.find((s) => s.value === "price-down")!.sort!)).toBe("„Price” (od najvećeg)");
    expect(t("roundPreview.pickAway", { club: "Barcelona" })).toBe("u gostima kod kluba Barcelona");
    const { appliesText } = await import("@/lib/injury-note");
    expect(appliesText({ kind: "expected", round: 16 })).toBe("Očekuje se da igra u 16. kolu");
  });

  it("keep the stat short forms and short stat labels as English writes them", async () => {
    const { t } = await import("@/lib/text");
    const keys = ["col.pos", "col.gp", "col.pf", "col.fd", "col.pps", "col.minl3", "col.sl3", "col.dl3", "gloss.pf", "box.col.fd", "club.col.gp", "standings.pf", "standings.w", "player.col.wl"] as const;
    expect(keys.map((key) => t(key))).toEqual(keys.map((key) => EN[key]));
    expect(t("sort.dl3.phone")).toBe("Sort.: Δ L3");
    expect(t("about.note.clubRoster.1")).toBe("GP = odigrane utakmice.");
    expect([t("match.quarter", { n: 1 }), t("match.overtime", { n: 1 })]).toEqual(["Q1", "OT1"]);
    // The long names in the hover bubbles stay Serbian.
    expect(t("col.pf.title")).not.toBe(EN["col.pf.title"]);
  });

  it("give every column's hover bubble its full Serbian name once, and only the glossary sentences that add to it", async () => {
    const { COLUMNS, columnHelp } = await import("@/lib/all-players");
    const help = (key: string) => columnHelp(COLUMNS.find((c) => c.key === key)!);
    expect(help("cr")).toBe("Cena, u kreditima. Koliko trenutno košta u fantasy igri. Menja se između kola, prema njegovoj formi.");
    expect(help("blk")).toBe("Blokade po utakmici. Šutevi protivnika koje je blokirao. Svaka blokada povećava PIR.");
    expect(help("usg")).toMatch(/^Koliko napada ide preko njega\. Korišćenje: /);
    // The glossary's "Pozicija: G bek, …" and "Fantasy poeni po utakmici: …" would say the name again.
    expect(help("pos")).toBe("G bek, F krilo, C centar. Gde postoji, to je pozicija iz fantasy igre.");
    expect(help("fpt")).toBe("Fantasy poeni po utakmici. Prosek ocena koje fantasy igra daje za svaku njegovu utakmicu.");
    expect(help("gp")).toBe("Odigrane utakmice");
    expect(help("next")).toBe("Sledeća utakmica njegovog kluba: protivnik (@ u gostima) i dan. Timovi se zaključavaju dan po dan.");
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

  it("title the header's form squares with the games there were, with the singular for one", async () => {
    const { formBefore } = await import("@/components/MatchHeader");
    expect([formBefore(1), formBefore(2), formBefore(5)]).toEqual(["Posl. utakmica pre ove", "Posl. 2 pre ove utakmice", "Posl. 5 pre ove utakmice"]);
  });

  it("write a season with a slash, and a credit amount with its decimal in the genitive", async () => {
    const format = await import("@/lib/format-language");
    expect([format.seasonLabelText("2026-27"), format.seasonLabelText("2026-27", "en"), format.seasonLabelText("2026")]).toEqual(["2026/27", "2026-27", "2026"]);
    const { seasonChip } = await import("@/lib/season");
    expect([seasonChip("E2026"), seasonChip("E2026", "en")]).toEqual(["2026/27", "26/27"]);
    const { t } = await import("@/lib/text");
    expect(t("about.priceChanges.text")).toContain("zaokruženo na 0,1 kredita.");
    expect(t("about.breakEven.text")).toContain("zaokruženo na 0,1 kredita.");
    const label = data.meta.season_label;
    expect(label).toMatch(/^\d{4}-\d{2}$/);
    const slashed = label.replace("-", "/");
    const { clubPageProps } = await import("@/lib/club-page");
    expect(clubPageProps(data, "BAR", () => null)!.header.season).toMatch(new RegExp(`^Sezona ${slashed}`));
    const { playerJsonLd } = await import("@/lib/structured-data");
    const ld = JSON.stringify(playerJsonLd(data, "moses-wright"));
    expect(ld).toContain(`EuroLeague sezona ${slashed}:`);
    expect(ld).not.toContain(label);
  });

  it("write a year as an ordinal with its dot, and drop that dot before another punctuation mark", async () => {
    const format = await import("@/lib/format-language");
    expect(format.dateYearText("2026-12-03T19:00:00Z", undefined, "UTC")).toBe("3. dec 2026.");
    expect(format.longDateText("2026-12-05T12:00:00Z", undefined, "UTC")).toBe("5. decembra 2026.");
    expect(format.sentenceDayText("2026-12-01", true)).toBe("1. decembra 2026.");
    const { t, textParts } = await import("@/lib/text");
    const day = format.sentenceDayText("2026-12-01", true);
    expect(t("nextGames.leftSummary", { club: "Efes", day })).toBe("Napustio klub Efes 1. decembra 2026.");
    expect(t("nextGames.leftLine", { club: "Efes", day })).toMatch(/^Napustio je klub Efes 1\. decembra 2026, pa /);
    expect(t("match.h2h.lastOn", { result: "Valencia 79–78", day: format.dateYearText("2026-12-03T19:00:00Z", undefined, "UTC") })).toBe(
      "Poslednji: Valencia 79–78, 3. dec 2026.",
    );
    expect(t("meta.match.descriptionDay", { clubs: "A – B", round: 15, day: format.longDateText("2026-12-03T19:00:00Z", undefined, "UTC") })).toContain(
      "15. EuroLeague kolo, 3. decembra 2026: sastavi",
    );
    expect(t("note.back.on", { day, after: "" })).toBe("Očekuje se povratak 1. decembra 2026.");
    expect(t("privacy.changed", { day })).toBe("Poslednja izmena 1. decembra 2026.");
    expect(textParts("nextGames.leftLine", { club: "Efes", day }).slice(0, 3)).toEqual(["Napustio je klub ", "Efes", " "]);
    expect(textParts("note.back.on", { day, after: "" }).filter((part) => part !== "")).toEqual(["Očekuje se povratak ", "1. decembra 2026", "."]);
    expect(format.ordinalText(16)).toBe("16.");
  });

  it("name a day and time in a sentence with the genitive month and \"u\" before the time", async () => {
    const format = await import("@/lib/format-language");
    expect(format.sentenceMomentText("2026-12-07T09:18:00Z", true, undefined, "Europe/Berlin")).toBe("7. decembra 2026. u 10:18");
    expect(format.sentenceMomentText("2026-12-07T11:23:00Z", false, undefined, "Europe/Berlin")).toBe("7. decembra u 12:23");
    const { updatedText } = await import("@/lib/match-page");
    const { t } = await import("@/lib/text");
    expect(t("injuries.updated", { ago: updatedText("2026-12-07T09:18:00Z", "Europe/Berlin")! })).toBe("Ažurirano 7. decembra 2026. u 10:18 (CET).");
    expect(t("news.lastChecked", { time: format.sentenceMomentText("2026-12-07T11:23:00Z", false, undefined, "Europe/Berlin") })).toBe("Poslednja provera: 7. decembra u 12:23.");
    expect(t("prices.asOf", { day: format.sentenceDayText("2026-12-04", true) })).toBe("Cene na dan 4. decembra 2026.");
  });

  it("agree points with their number, keep a win share's zero and write ordinal ranges", async () => {
    const { shotSummary } = await import("@/lib/shot-map");
    const shots = (made: number, three: boolean) => Array.from({ length: made }, () => ({ made: true, three }));
    expect(shotSummary([...shots(7, true), { made: false, three: false }])).toBe("8 šuteva · pogođeno 7 · 88% · 21 poen");
    expect(shotSummary(shots(1, false))).toMatch(/ · 2 poena$/);
    const { winShare } = await import("@/lib/club-page");
    expect([winShare(0.6), winShare(1), winShare(null)]).toEqual(["0,600", "1,000", "–"]);
    const { t } = await import("@/lib/text");
    expect(t("player.split.topHalfNote", { half: 10, round: 15 })).toBe("Gornja polovina: mesta od 1. do 10. posle 15. kola.");
    expect(t("hint.whatMeans", { label: "PIR" })).toBe("Šta znači „PIR”");
  });

  it("write countries and cities in Serbian, arenas and unknown places as the data writes them", async () => {
    const { placeName } = await import("@/lib/place-names");
    expect(["France", "Serbia", "United States of America", "Belgrade", "Munich", "Atlantis"].map((name) => placeName(name))).toEqual([
      "Francuska", "Srbija", "SAD", "Beograd", "Minhen", "Atlantis",
    ]);
    expect(placeName("France", "en")).toBe("France");
    const { clubPageProps } = await import("@/lib/club-page");
    const barcelona = clubPageProps(data, "BAR", () => null)!.header;
    expect(barcelona.place).toBe("Barselona, Španija");
    expect(barcelona.arena).toBe(data.clubPages.clubs.BAR.arena);
  });

  it("say fantasy in English, name round ranges and award rounds with ordinals, and agree the coach label", async () => {
    expect(Object.values(SR).flatMap((entry) => forms(entry as Entry)).filter((text) => /fantazi/i.test(text))).toEqual([]);
    const { t } = await import("@/lib/text");
    expect(t("player.roundsName", { first: "3", last: "14" })).toBe("od 3. do 14. kola");
    expect(t("records.trendChart", { name: "PIR", first: 1, last: 15 })).toBe("PIR po kolu, od 1. do 15. kola");
    const { awardsCardProps } = await import("@/lib/round-awards");
    const chip = (rounds: number[]) =>
      awardsCardProps(
        { value_min_minutes: 10, rounds: rounds.map((round) => ({ round, awards: [{ key: "mvp" as const, winners: ["P1"], value: 30 }] })) },
        "P1",
        "Doe",
        "2026-27",
      ).won[0].chip;
    expect([chip([6]), chip([6, 12]), chip([6, 12, 18])]).toEqual(["1× · 6. kolo", "2× · 6. i 12. kolo", "3× · 6., 12. i 18. kolo"]);
    expect([1, 2].map((count) => t("club.coach", { names: "X", count }))).toEqual(["Trener: X", "Treneri: X"]);
  });

  it("put EuroLeague before the noun it describes", async () => {
    const { t } = await import("@/lib/text");
    expect(t("meta.preview.roundDescription", { round: 16 })).toMatch(/^16\. EuroLeague kolo: /);
    expect(t("meta.past.description", { round: 15 })).toMatch(/^Rezultati 15\. EuroLeague kola: /);
    expect(t("career.noGamesSince", { season: "2024-25" })).toBe("Nema EuroLeague utakmica od sezone 2024-25.");
  });

  it("write a player's position and status in lower case after an en dash in his description", async () => {
    const { playerMeta } = await import("@/lib/page-meta");
    expect(playerMeta(data, "alberto-abalde")!.description).toMatch(/^Alberto Abalde \(Real Madrid, krilo\) – ne igra \(prst na nozi\)\. /);
  });

  it("say when a player is expected back in a month or a part of it as Serbian says it", async () => {
    const { returnSentence } = await import("@/lib/injury-note");
    const base = (NOTE_CASES.find((c) => c.name === "late in a month")!.parts as NoteParts).return!;
    const inMonth = (part: "early" | "mid" | "late" | null) => returnSentence({ ...base, period: { from: { part, month: 2, year: 2027 }, to: null } });
    expect(inMonth(null)).toBe("Očekuje se povratak tokom februara 2027.");
    expect(inMonth("early")).toBe("Očekuje se povratak početkom februara 2027.");
    expect(inMonth("mid")).toBe("Očekuje se povratak sredinom februara 2027.");
    expect(inMonth("late")).toBe("Očekuje se povratak krajem februara 2027.");
  });

  it("agree every counted line with its number, and quote the labels the notes name", async () => {
    const { t } = await import("@/lib/text");
    expect([1, 3].map((count) => t("shots.unplaced", { count }))).toEqual([
      "Bez pozicije: 1; uračunat iznad, nije na mapi.",
      "Bez pozicije: 3; uračunati iznad, nisu na mapi.",
    ]);
    expect([18, 22].map((count) => t("club.ratingsSummary", { count }))).toEqual([
      "Svih 18 timova · napad, odbrana, tempo",
      "Sva 22 tima · napad, odbrana, tempo",
    ]);
    expect([1, 3, 5].map((count) => t("match.fan.last5Title", { count }))).toEqual([
      "Fantasy poeni po utakmici u njegovoj poslednjoj 1 utakmici",
      "Fantasy poeni po utakmici u njegove poslednje 3 utakmice",
      "Fantasy poeni po utakmici u njegovih poslednjih 5 utakmica",
    ]);
    expect(t("match.fantasy.lead", { name: "Doe", points: "12,0", count: 3 })).toBe("Doe 12,0 fantasy p. u poslednje 3");
    expect(t("about.dvp.pir")).toContain("kartica „PIR tima” na stranici kluba");
    expect(t("about.note.injuryReport.4")).toMatch(/^„Next game” prikazuje/);
    expect(t("about.data.sources")).toContain("iz javnog EuroLeague izvora podataka.");
    // Table headers are English on the Serbian site too, so the notes quote them in English.
    expect(t("about.note.injuryReport.4")).toContain(`„${t("injuries.col.next")}”`);
    expect(t("about.note.dvpTable.2")).toMatch(new RegExp(`^„${t("defence.scored")}” je .*; „${t("defence.allowed")}” je `));
    expect(t("about.note.teamRatings.1")).toMatch(new RegExp(`^„${t("club.col.off")}” i „${t("club.col.def")}” su`));
    expect(t("about.note.teamRatings.2")).toMatch(new RegExp(`^„${t("club.col.pace")}” je`));
    expect(t("about.note.priceTable.6")).toContain(`„${t("prices.col.breakEven")}”`);
    expect(t("about.note.injuryReport.5")).toContain(`„${t("injuries.col.return")}” i „${t("injuries.col.misses")}”`);
    expect(t("box.teamRow")).toContain(`„${t("box.team")}”`);
    expect(SR["about.consistency.text"]).toContain(`„${t("col.spr")}” i „${t("col.abv")}”`);
  });

  it("agree counted words with the number, and write a win share with its leading zero", async () => {
    const { t } = await import("@/lib/text");
    expect(t("club.seats", { seats: "15.431", count: 15431 })).toBe("15.431 mesto");
    expect(t("club.seats", { seats: "10.300", count: 10300 })).toBe("10.300 mesta");
    expect([1, 3, 6].map((count) => t("match.fantasy.allOut", { count }))).toEqual(["1 igrač ne igra", "Sva 3 igrača ne igraju", "Svih 6 igrača ne igra"]);
    expect([1, 3, 10].map((count) => t("club.lastN", { count }))).toEqual(["poslednja 1", "poslednje 3", "poslednjih 10"]);
    expect(t("club.formSummary", { wins: "2 pobede", losses: "1 poraz", count: 3 })).toBe("2 pobede, 1 poraz u poslednje 3");
    expect([2, 10].map((count) => t("pastRound.played", { played: 1, count }))).toEqual(["Odigrano 1 od 2 utakmice", "Odigrano 1 od 10 utakmica"]);
    expect(t("ld.assists", { value: "1,1" })).toBe("1,1 asistencije");
    const { pctText } = await import("@/lib/standings");
    expect([pctText(0.8), pctText(1), pctText(null)]).toEqual(["0,800", "1,000", "0,000"]);
  });

  it("name each part of a mixed round list on its own: a run from and to, a single round in", async () => {
    const { noteText } = await import("@/lib/injury-note");
    const base = NOTE_CASES.find((c) => c.name === "a run of rounds")!.parts as NoteParts;
    const out = (rounds: number[]) => noteText({ ...base, rounds });
    expect([[16, 17, 18, 20], [14, 16, 17, 18], [12, 13, 16, 17, 18], [10, 12, 13, 16]].map(out)).toEqual([
      "Ne igra od 16. do 18. kola i u 20. kolu.",
      "Ne igra u 14. kolu i od 16. do 18. kola.",
      "Ne igra od 12. do 13. kola i od 16. do 18. kola.",
      "Ne igra u 10. kolu, od 12. do 13. kola i u 16. kolu.",
    ]);
    expect(out([16, 18])).toBe("Ne igra u 16. i 18. kolu.");
  });

  it("name a year two return days share once, after the last day", async () => {
    const { noteText } = await import("@/lib/injury-note");
    const base = NOTE_CASES.find((c) => c.name === "a length with a range of days")!.parts as NoteParts;
    const back = { ...base.return!, since: "2026-11-22", date: "2027-02-22", date_to: "2027-03-22", length: { low: 3, high: 4, unit: "month" as const, kind: "" as const } };
    expect(noteText({ ...base, return: back })).toBe("Ne igra u 16. kolu. Van terena 3–4 meseca od 22. novembra: povratak između 22. februara i 22. marta 2027.");
    expect(noteText({ ...base, return: { ...back, date: "2026-12-28", date_to: "2027-01-10" } })).toContain("povratak između 28. decembra i 10. januara 2027.");
  });

  it("name a player's injury in his description with the Serbian list's words, never the source's English", async () => {
    const { playerMeta } = await import("@/lib/page-meta");
    const player = data.players.find((p) => p.slug === "alberto-abalde")!;
    const withReason = (reason: NoteParts["reason"], type: string) => {
      const copy = structuredClone(data);
      const entry = copy.injuries.entries.find((e) => e.player_code === player.code)!;
      Object.assign(entry, { status: "out", injury_type: type, note_parts: { ...entry.note_parts, reason } });
      return playerMeta(copy, player.slug)!.description;
    };
    expect(withReason({ kind: "injury", part: "toe" }, "Toe")).toContain(" – ne igra (prst na nozi).");
    expect(withReason({ kind: "part", part: "knee" }, "Knee")).toContain(" – ne igra (koleno).");
    expect(withReason({ kind: "named", injury: "meniscus" }, "Meniscus injury")).toContain(" – ne igra (povreda meniskusa).");
    expect(withReason({ kind: "named", injury: "torn_acl" }, "Torn ACL")).toContain(" – ne igra (pokidan prednji ukršteni ligament).");
    expect(withReason({ kind: "injury", part: "achilles" }, "Achilles")).toContain(" – ne igra (Ahilova tetiva).");
    // The source's own English words: the reviewed phrase list's Serbian; words it lacks leave the bracket out.
    expect(withReason({ kind: "written", text: "Calf strain" }, "Calf strain")).toContain(" – ne igra (istegnuće lista).");
    const written = withReason({ kind: "written", text: "Sore toe after a dunk" }, "Sore toe after a dunk");
    expect(written).toContain(" – ne igra.");
    expect(written).not.toMatch(/sore|toe|dunk|ne igra \(/i);
  });

  it("write injury notes in Serbian from the same parts as English, the owner's and the source's words as written", async () => {
    const { noteText } = await import("@/lib/injury-note");
    expect(Object.fromEntries(NOTE_CASES.map((c) => [c.name, noteText(c.parts as NoteParts)]))).toEqual(SR_NOTES);
  });
});

/** Each case of tests/fixtures/injury-notes.json (the export's English notes) as the Serbian pages write it. */
const SR_NOTES: Record<string, string> = {
  "body part from the source's words": "Povreda skočnog zgloba. Ne igra u 16. kolu.",
  "injury with no body part": "Povreda. Ne igra u 16. kolu.",
  "body part as the source's injury field": "Koleno. Upitan u 16. kolu.",
  "our label for a named injury": "Pokidan prednji ukršteni ligament. Ne igra u 16. kolu.",
  "the source's own wording": "Plantar fasciitis. Ne igra u 16. kolu.",
  "illness": "Bolest. Odluka pred utakmicu u 15. kolu.",
  "coach's decision": "Odluka trenera. Očekuje se da igra u 15. kolu.",
  "personal reasons": "Lični razlozi. Ne igra u 16. kolu.",
  "family reasons": "Porodični razlozi. Upitan u 16. kolu.",
  "rest": "Odmor. Ne igra u 16. kolu.",
  "suspension": "Suspenzija. Ne igra od 16. do 17. kola.",
  "no reason, out": "Ne igra u 16. kolu.",
  "no reason, on the report": "Na listi povređenih u 16. kolu. Bez dodatnih detalja.",
  "no reason, on the report with a comment": "Na listi povređenih u 16. kolu.",
  "not in the squad": "Nije u sastavu za 15. kolo. Razlog nije naveden.",
  "a run of rounds": "Ne igra od 16. do 18. kola.",
  "rounds broken by a moved game": "Ne igra od 16. do 22. kola, u 24. kolu i u 23. kolu.",
  "two rounds": "Upitan u 16. i 18. kolu.",
  "open-ended with no return": "Povreda Ahilove tetive. Ne igra, datum povratka nije poznat.",
  "open-ended with a return": "Ne igra u 16. kolu. Očekuje se povratak u 18. kolu.",
  "fantasy game's Out": "Povreda lista. Ne igra u 16. kolu. Fantasy igra ga vodi kao igrača koji ne igra.",
  "season over": "Povreda kolena. Ne igra do kraja sezone.",
  "season over while doubtful": "Upitan u 16. kolu. Ne igra do kraja sezone.",
  "owner's note": "Rested after a long trip. Očekuje se povratak 7. decembra. Fantasy igra ga vodi kao igrača koji ne igra.",
  "owner's note, season over": "Surgery on Monday. Ne igra do kraja sezone.",
  "return day": "Ne igra u 16. kolu. Očekuje se povratak 7. decembra.",
  "return day next year": "Ne igra u 16. kolu. Očekuje se povratak 2. januara 2027.",
  "return day in September": "Ne igra u 16. kolu. Očekuje se povratak 5. septembra 2027.",
  "return round": "Ne igra u 16. kolu. Očekuje se povratak u 18. kolu.",
  "return round the status is for": "Upitan u 16. kolu.",
  "return rounds": "Ne igra u 16. kolu. Očekuje se povratak između 19. i 21. kola.",
  "return round at the earliest": "Ne igra u 16. kolu. Očekuje se povratak najranije u 21. kolu.",
  "late in a month": "Ne igra u 16. kolu. Očekuje se povratak krajem januara 2027.",
  "end of a month": "Ne igra u 16. kolu. Očekuje se povratak krajem aprila 2027.",
  "between two parts of months": "Ne igra u 16. kolu. Očekuje se povratak u periodu od sredine februara do sredine marta 2027.",
  "between months of two years": "Ne igra u 16. kolu. Očekuje se povratak u periodu od decembra 2026 do početka januara 2027.",
  "not before a month": "Ne igra u 16. kolu. Povratak se ne očekuje pre februara 2027.",
  "a month after the last game": "Ne igra u 16. kolu. Očekuje se povratak tokom juna 2027, posle poslednje utakmice kluba.",
  "a length with a range of days": "Ne igra u 16. kolu. Van terena 2–3 nedelje od 26. novembra: povratak između 10. decembra i 17. decembra.",
  "about a length": "Ne igra u 16. kolu. Van terena približno 1 mesec od 2. decembra: povratak oko 2. januara 2027.",
  "up to a length": "Ne igra u 16. kolu. Van terena najviše 3 meseca od 6. novembra: povratak do 6. februara 2027.",
  "a length after the last game": "Ne igra u 16. kolu. Van terena 6 meseci od 8. decembra: povratak oko 8. juna 2027, posle poslednje utakmice kluba.",
  "a length with no day to count from": "Ne igra u 16. kolu. Van terena nekoliko meseci.",
  "a single day of length": "Odluka pred utakmicu u 16. kolu. Van terena 1 dan.",
  "return day after the last game": "Ne igra u 16. kolu. Očekuje se povratak 5. jula 2027, posle poslednje utakmice kluba.",
};

describe("the English build", () => {
  it("is unchanged: lang=en, plain addresses, English words", async () => {
    vi.resetModules();
    const Layout = (await import("@/app/(site)/layout")).default as ComponentType<{ children: ReactNode }>;
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(createElement(Layout, null, null)), "text/html");
    expect(doc.documentElement.getAttribute("lang")).toBe("en");
    const links = [...doc.querySelectorAll("a[href^='/']")].filter((a) => !a.closest(".langmenu")).map((a) => a.getAttribute("href")!);
    expect(links.filter((href) => href.startsWith("/sr/"))).toEqual([]);
    expect(doc.querySelector("footer")?.textContent).toContain(EN["footer.legal"]);
  });
});

describe("moving a language build into out/<lang>/", () => {
  it("keeps the language's pages and scripts and leaves out what the English build serves for the whole site", () => {
    const root = mkdtempSync(path.join(tmpdir(), "efh-lang-"));
    const build = path.join(root, "out-sr");
    for (const file of ["index.html", "player/x/index.html", "_next/static/a.js", "404.html", "search-index.json", "admin/team-card/index.html", "sitemap.xml", "robots.txt", "news.xml", "llms.txt", "share.png"]) {
      mkdirSync(path.dirname(path.join(build, file)), { recursive: true });
      writeFileSync(path.join(build, file), "x");
    }
    mkdirSync(path.join(root, "out"));
    moveLanguageBuild(build, path.join(root, "out"), "sr", ["share.png"]);
    expect(readdirSync(path.join(root, "out", "sr")).sort()).toEqual(["404.html", "_next", "index.html", "player", "search-index.json"]);
    expect(() => moveLanguageBuild(build, path.join(root, "out"), "en", [])).toThrow(/English/);
  });
});
