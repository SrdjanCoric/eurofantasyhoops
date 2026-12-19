import { createElement, isValidElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ENGLISH_LABELS } from "@/lib/english-labels";
import { INJURY_PHRASES_ES } from "@/lib/injury-phrases-es";
import { INJURY_PHRASES_SR } from "@/lib/injury-phrases-sr";
import { dataTerms, keepsTerm, NEVER_TRANSLATED } from "@/lib/never-translate";
import { readSiteData, type NoteParts } from "@/lib/site-data";
import { EN } from "@/lib/text-en";
import { ES, SAME_AS_ENGLISH, SPANISH_ENGLISH_LABELS } from "@/lib/text-es";
import NOTE_CASES from "./fixtures/injury-notes.json";

vi.mock("next/navigation", () => ({ usePathname: () => "/injuries/", notFound: () => { throw new Error("not found"); } }));

type Entry = string | Record<string, string>;
const forms = (entry: Entry) => (typeof entry === "string" ? [entry] : Object.values(entry));
const holes = (entry: Entry) => new Set(forms(entry).flatMap((text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1])));
const keys = Object.keys(EN) as (keyof typeof EN)[];
const en = (key: keyof typeof EN) => EN[key] as Entry;
const es = (key: keyof typeof EN) => ES[key] as Entry;

// ---------------------------------------------------------------------------------------------------
// The Spanish list: every English entry, in the Spanish of Spain, with the same placeholders, Spanish
// plural forms and the agreed terms kept.

/** A decimal point as English writes it ("50.4"); Spanish writes "50,4" and groups thousands with a dot ("15.431"). */
const ENGLISH_DECIMAL = /(?<![\d.])\d+\.(\d{1,2}|\d{4,})(?![\d.])/;

/** Words Spanish spells as English does, and the English headers the Spanish site keeps. */
const SPANISH_TOO = new Set(["Club", "Final", "Personal", "Tendinitis", "Fantasy", "Status", "Start", "Spread", "Starts", "Zone"]);

describe("the Spanish text list", () => {
  it("has every English entry and nothing else", () => {
    expect(Object.keys(ES).sort()).toEqual([...keys].sort());
  });

  it("fills the same placeholders as English", () => {
    const wrong = keys.filter((key) => [...holes(en(key))].sort().join() !== [...holes(es(key))].sort().join());
    expect(wrong).toEqual([]);
  });

  it("gives Spanish's two plural forms, and only where English counts", () => {
    const plural = keys.filter((key) => typeof es(key) !== "string");
    expect(plural.length).toBeGreaterThan(40);
    for (const key of plural) {
      expect(Object.keys(es(key)).sort(), key).toEqual(["one", "other"]);
      expect(typeof en(key) !== "string" || holes(en(key)).has("count"), key).toBe(true);
    }
  });

  it("keeps every agreed term the English entry has", () => {
    const lost = keys.flatMap((key) =>
      NEVER_TRANSLATED.filter((term) => forms(en(key)).some((text) => keepsTerm(text, term)) && !forms(es(key)).every((text) => keepsTerm(text, term))).map(
        (term) => `${key}: ${term}`,
      ),
    );
    expect(lost).toEqual([]);
  });

  it("uses the words of Spain, never Latin American ones, and Spanish angle quotes", () => {
    // Latin American words with a different one in Spain ("cancha" for "pista", "puntaje" for
    // "puntuación", "plantel" for "plantilla", "fecha" for "jornada" …), and English quote marks.
    const american = /\b(cancha\p{L}*|básquet\p{L}*|basquet\p{L}*|puntaje\p{L}*|plantel\p{L}*|fecha \d|computadora|celular|ingres\p{L}*|chequ\p{L}*|clique\p{L}*|clicke\p{L}*|ustedes|acá|ahorita|arquero|tablero|lindo)\b/iu;
    expect(keys.flatMap((key) => forms(es(key)).filter((text) => american.test(text)).map((text) => `${key}: ${text}`))).toEqual([]);
    expect(keys.flatMap((key) => forms(es(key)).filter((text) => /[“”"]/.test(text)).map((text) => `${key}: ${text}`))).toEqual([]);
    // A round is a "jornada" throughout.
    expect(forms(es("status.round"))).toEqual(["Jornada"]);
  });

  it("differs from English except where the entry is only placeholders, signs, agreed short forms and headers", () => {
    const same = keys.filter((key) => JSON.stringify(en(key)) === JSON.stringify(es(key)));
    expect(same.sort()).toEqual([...new Set(SAME_AS_ENGLISH)].sort());
    const labels = [...ENGLISH_LABELS, ...SPANISH_ENGLISH_LABELS];
    for (const key of SAME_AS_ENGLISH.filter((k) => !labels.includes(k))) {
      const words = forms(es(key)).join(" ").replace(/\{\w+\}/g, " ").match(/\p{L}+/gu) ?? [];
      expect(words.filter((w) => w.length > 4 && !SPANISH_TOO.has(w) && !NEVER_TRANSLATED.some((term) => term.toLowerCase().includes(w.toLowerCase()))), key).toEqual([]);
    }
  });

  it("keeps every table and column header in English, and only short labels, never a sentence", () => {
    for (const key of [...ENGLISH_LABELS, ...SPANISH_ENGLISH_LABELS]) {
      expect(ES[key], key).toEqual(EN[key]);
      const text = forms(es(key)).join(" ").replace(/\{\w+\}/g, "");
      expect(text.length <= 30 && !/[!?:;]\s*$|\p{Ll}[.!?]\s+\p{Lu}\p{Ll}/u.test(text), `${key}: ${text}`).toBe(true);
    }
  });

  it("says the time zone, a season-ending absence, the support note and the price table's «Cualquiera» the way the reviewers agreed", () => {
    expect(es("club.timesAre")).toBe("hora {zone}");
    expect(es("injuries.back.seasonOver")).toBe("No vuelve esta temporada");
    expect(es("footer.tip")).toBe("{lead} Apoya la web para que siga así.");
    expect(es("site.support")).toBe("Apoya la web");
    expect(es("about.note.priceTable.4")).toBe("«Cualquiera» = está en el precio mínimo, 4,0 créditos, así que lo mantiene haga lo que haga.");
  });
});

// ---------------------------------------------------------------------------------------------------
// The Spanish build: every page, in Spanish, under /es/.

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

/** Loads `ROUTES` and the site layout as the Spanish build does, with `list` as the Spanish list. */
async function spanishBuild(list: "marked" | "real") {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SITE_LANG", "es");
  if (list === "marked") {
    const { markedList } = await import("@/lib/text-guard");
    const mark = async (original: () => Promise<{ ES: Record<string, unknown> }>) => ({ ...(await original()), ES: markedList((await original()).ES) });
    vi.doMock("@/lib/text-es.ts", mark);
    vi.doMock("@/lib/text-es", mark);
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
  vi.doUnmock("@/lib/text-es.ts");
  vi.doUnmock("@/lib/text-es");
  vi.unstubAllEnvs();
  vi.resetModules();
}

describe("every Spanish page takes its words from the Spanish list (the guard against new English)", () => {
  let build: Awaited<ReturnType<typeof spanishBuild>>;
  beforeAll(async () => {
    build = await spanishBuild("marked");
  }, 120_000);
  afterAll(restore);

  it("leaves nothing unlisted in the header, footer and dashboard", async () => {
    const page = await html(createElement(build.Layout, null, await build.routes["/"].default(props())));
    const doc = new DOMParser().parseFromString(page, "text/html");
    expect(doc.querySelector("header")?.textContent).toContain("⟦Panel de la EuroLeague⟧");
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

describe("the comparison page with players chosen, in Spanish", () => {
  let build: Awaited<ReturnType<typeof spanishBuild>>;
  beforeAll(async () => {
    build = await spanishBuild("marked");
  }, 120_000);
  afterAll(restore);

  it("reads the table and chart notes from the Spanish list, with no other English", async () => {
    const { FOUR, renderCompare } = await import("./compare-helpers");
    const view = renderCompare({ players: FOUR });
    const feet = [...view.container.querySelectorAll("p.foot")].map((p) => p.textContent ?? "");
    for (const note of [ES["compare.tableNote"], ES["compare.chartNote"]]) expect(feet.some((f) => f.includes(note))).toBe(true);
    const found = build.guard.leftovers(view.container, fromData).filter((l) => !/Login|Sasha|Moses|Nadir|Aliou/.test(l));
    expect(found).toEqual([]);
  });
});

describe("the Spanish pages", () => {
  let build: Awaited<ReturnType<typeof spanishBuild>>;
  let player: Document;
  let playerMeta: Meta;
  const moses = data.players.find((p) => p.slug === "moses-wright")!;
  beforeAll(async () => {
    build = await spanishBuild("real");
    const route = build.routes["/player/[slug]/"];
    playerMeta = await route.generateMetadata!(props({ slug: moses.slug }));
    const body = await html(createElement(build.Layout, null, await route.default(props({ slug: moses.slug }))));
    player = new DOMParser().parseFromString(body, "text/html");
  }, 120_000);
  afterAll(restore);

  it("say lang=es and read in Spanish", () => {
    expect(player.documentElement.getAttribute("lang")).toBe("es");
    expect(player.querySelector("footer")?.textContent).toContain(ES["footer.legal"]);
    expect(playerMeta.title).toBe(`${moses.name}: estadísticas fantasy, precio y forma | Euro Fantasy Hoops`);
  });

  it("link every site page under /es/, and the data files and images at the plain address", () => {
    const links = [...player.querySelectorAll("a[href^='/']")].map((a) => a.getAttribute("href")!);
    expect(links.length).toBeGreaterThan(20);
    // The language menu links the other languages on purpose; the status changes feed is one English feed.
    const outside = links.filter((href) => !href.startsWith("/es/") && href !== "/news.xml" && !player.querySelector(`.langmenu a[href="${href}"]`));
    expect(outside).toEqual([]);
  });

  it("give the canonical address under /es/", () => {
    expect(playerMeta.alternates?.canonical).toBe(`https://eurofantasyhoops.com/es/player/${moses.slug}/`);
    expect(playerMeta.alternates?.languages?.es).toBe(`https://eurofantasyhoops.com/es/player/${moses.slug}/`);
  });

  it("keep the agreed terms and the names as the data writes them", () => {
    const text = player.body.textContent ?? "";
    expect(text).toContain(moses.name);
    expect(text).toContain(data.clubs.find((c) => c.code === moses.club)!.name);
    for (const term of ["PIR", "PTS", "REB", "AST", "EuroLeague"]) expect(text, term).toContain(term);
    expect(text).not.toMatch(/Euroliga/);
  });

  it("write numbers with a decimal comma and dates with Spanish day and month names", async () => {
    const text = player.querySelector("main")?.textContent ?? "";
    expect(text).toMatch(/\d,\d/);
    expect(text).not.toMatch(ENGLISH_DECIMAL);
    const { givenNumber, numberText } = await import("@/lib/minus");
    expect([givenNumber(50.4), givenNumber(50), givenNumber(-7.25)]).toEqual(["50,4", "50", "−7,25"]);
    const format = await import("@/lib/format-language");
    expect([numberText(-2.75, 1), numberText(15431.5, 1), format.percentText(45), format.groupedText(15431)]).toEqual(["−2,8", "15.431,5", "45\u00a0%", "15.431"]);
    expect(format.dayText("2026-12-10T19:00:00Z", undefined, "UTC")).toBe("jue, 10 dic");
    expect(format.longDateText("2027-01-05T12:00:00Z", undefined, "UTC")).toBe("5 de enero de 2027");
    expect([0, 2, 8, 11].map((m) => format.monthInSentence(m))).toEqual(["enero", "marzo", "septiembre", "diciembre"]);
  });

  it("put a space before every percent sign, and leave English and Serbian as they were", async () => {
    expect(player.querySelector("main")?.textContent ?? "").not.toMatch(/\d%/);
    const format = await import("@/lib/format-language");
    expect([format.percentSign(), format.percentSign("en"), format.percentSign("sr")]).toEqual(["\u00a0%", "%", "%"]);
    expect([format.percentText(45.25, 1, "en"), format.percentText(45.25, 1, "sr")]).toEqual(["45.3%", "45,3%"]);
    for (const key of ["zones.line", "about.fantasy.text", "about.playerDifficulty.text", "about.priceChanges.text", "about.breakEven.text"] as const) {
      expect(forms(es(key)).join(" "), key).not.toMatch(/[\d}]%/);
    }
  });

  it("give each column's hover bubble its full name once, and only the glossary sentences that add to it", async () => {
    const { COLUMNS, columnHelp } = await import("@/lib/all-players");
    const help = (key: string) => columnHelp(COLUMNS.find((c) => c.key === key)!);
    expect(help("pos")).toBe("G base, F alero, C pívot. Es la posición del juego fantasy cuando el juego le asigna una.");
    expect(help("fpt")).toBe("Puntos fantasy por partido. La puntuación que da el juego fantasy a cada uno de sus partidos, de media.");
    expect(help("ts")).toBe("Porcentaje de tiro real. Un solo número para los tiros de dos, los triples y los tiros libres juntos.");
    expect(help("gp")).toBe("Partidos jugados");
    expect(help("p3")).toBe("Porcentaje en triples");
    // A sentence that shares a word or two with the name but says something new stays.
    expect(help("next")).toBe("El próximo partido de su club: el rival (@ fuera) y el día. Las plantillas se cierran día a día.");
    expect(help("cr")).toBe("Precio, en créditos. Lo que cuesta ahora mismo en el juego fantasy. Cambia entre jornadas según su forma.");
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

  it("give a shot zone's rates one decimal each, a round one too, and a zero difference no sign", async () => {
    const { shotZonesProps } = await import("@/lib/shot-zones");
    const zone = { zone: "paint", shots: 58, made: 29, share: 87.9, made_pct: 50, points_per_shot: 1, league_points_per_shot: 1.1, versus_league: "below", frequency_percentile: 50, payoff_percentile: 50 } as const;
    expect(shotZonesProps({ total_shots: 66, placed_shots: 66, points_per_shot: 1, by_zone: [zone] }).zones[0].line).toBe("58 tiros · 87,9\u00a0% de sus tiros · 50,0\u00a0% de acierto");
    const { signedText } = await import("@/lib/format-language");
    expect([signedText(0.04), signedText(-0.04), signedText(0.06)]).toEqual(["0,0", "0,0", "+0,1"]);
  });

  it("title the header's form squares with the games there were, in Spanish", async () => {
    const { formBefore } = await import("@/components/MatchHeader");
    expect([formBefore(1), formBefore(2), formBefore(5)]).toEqual(["Último partido antes de este", "Últimos 2 antes de este partido", "Últimos 5 antes de este partido"]);
  });

  it("write the season in the header with the start year in full", async () => {
    const { seasonChip } = await import("@/lib/season");
    expect([seasonChip("E2026"), seasonChip("E2026", "en"), seasonChip("E2026", "sr")]).toEqual(["2026/27", "26/27", "2026/27"]);
    expect(player.querySelector("header .season")?.textContent).toContain("Temporada 2026/27");
  });

  it("write a place in the standings as a Spanish ordinal", async () => {
    const format = await import("@/lib/format-language");
    expect([1, 3, 16].map((n) => format.ordinalText(n))).toEqual(["1.º", "3.º", "16.º"]);
    const { t } = await import("@/lib/text");
    expect(t("meta.club.descriptionPlace", { club: "Barcelona", place: format.ordinalText(3), record: "10 victorias y 5 derrotas" })).toMatch(
      /^Barcelona: 3\.º en la clasificación de la EuroLeague, 10 victorias y 5 derrotas\. /,
    );
  });

  it("name a day inside a sentence with \"de\" before the full month and the year, short months only in compact cells", async () => {
    const format = await import("@/lib/format-language");
    expect(format.sentenceDayText("2026-11-22", false)).toBe("22 de noviembre");
    expect(format.sentenceDayText("2026-12-07", true)).toBe("7 de diciembre de 2026");
    expect(format.calendarDayText("2026-12-07", true)).toBe("7 dic 2026");
    expect(format.sentenceMomentText("2026-12-07T09:18:00Z", true, undefined, "Europe/Berlin")).toBe("7 de diciembre de 2026, 10:18");
    expect(format.sentenceMomentText("2026-12-07T11:23:00Z", false, undefined, "Europe/Berlin")).toBe("7 de diciembre, 12:23");
    const { updatedText } = await import("@/lib/match-page");
    const { t } = await import("@/lib/text");
    expect(t("injuries.updated", { ago: updatedText("2026-12-07T09:18:00Z", "Europe/Berlin")! })).toBe("Actualizado: 7 de diciembre de 2026, 10:18 (CET).");
    expect(t("news.lastChecked", { time: format.sentenceMomentText("2026-12-07T11:23:00Z", false, undefined, "Europe/Berlin") })).toBe(
      "Última comprobación: 7 de diciembre, 12:23.",
    );
    expect(t("prices.asOf", { day: format.sentenceDayText("2026-12-04", true) })).toBe("Precios a día 4 de diciembre de 2026");
    const { injuriesMeta, roundMeta } = await import("@/lib/page-meta");
    const updated = structuredClone(data);
    updated.injuries.updated_at = "2026-12-07T10:00:00Z";
    expect(injuriesMeta(updated).description).toMatch(/ Actualizado el 7 de diciembre de 2026\.$/);
    const round = structuredClone(data);
    round.roundPreview.games = round.roundPreview.games.slice(0, 2).map((g, i) => ({ ...g, date: i === 0 ? "2026-12-10T17:45:00Z" : "2026-12-11T19:45:00Z" }));
    expect(roundMeta(round).description).toContain("10–11 de diciembre de 2026:");
    const { leftClubLine } = await import("@/lib/player-next-games");
    expect(leftClubLine("Efes", "2026-12-01")).toBe("Dejó el Efes el 1 de diciembre de 2026, así que no tiene próximos partidos.");
  });

  it("name a club in a sentence with its article, as Spain's press does: \"el\", \"la Virtus\", \"del\" and \"al\"", async () => {
    const { clubInSentence } = await import("@/lib/club-in-sentence");
    const { t } = await import("@/lib/text");
    expect([clubInSentence("Real Madrid"), clubInSentence("Virtus"), clubInSentence("Virtus Bologna"), clubInSentence("Real Madrid", true)]).toEqual([
      "el Real Madrid",
      "la Virtus",
      "la Virtus Bologna",
      "El Real Madrid",
    ]);
    expect([clubInSentence("Real Madrid", false, "en"), clubInSentence("Virtus", true, "sr")]).toEqual(["Real Madrid", "Virtus"]);
    expect(t("game.vs", { club: clubInSentence("Barcelona") })).toBe("contra el Barcelona");
    expect(t("game.at", { club: clubInSentence("Barcelona") })).toBe("en la pista del Barcelona");
    expect(t("game.at", { club: clubInSentence("Virtus") })).toBe("en la pista de la Virtus");
    expect(t("box.title", { club: clubInSentence("Real Madrid") })).toBe("Estadísticas del Real Madrid");
    expect(t("standings.lead", { team: clubInSentence("Virtus", true), wins: 10, losses: 2 })).toBe("La Virtus lidera con 10–2");
    // A club code keeps no article.
    expect(t("players.nextHome", { club: "ASV", day: "jue" })).toBe("vs. ASV · jue");
    const { standingsCardProps } = await import("@/lib/standings");
    expect(standingsCardProps(data, () => null).summary).toMatch(/^(El|La) \S.* lidera con \d/);
  });

  it("quote an English header inside a sentence with its own capitals, and say a pick's away game in words", async () => {
    const { t } = await import("@/lib/text");
    const { sortLabel, PHONE_SORTS } = await import("@/lib/injury-filters");
    const sort = (value: string) => PHONE_SORTS.find((s) => s.value === value)!.sort!;
    expect(sortLabel(sort("price-down"))).toBe("«Price» (de mayor a menor)");
    expect(sortLabel(sort("pir-down"))).toBe("«PIR» (de mayor a menor)");
    expect(t("hint.whatMeans", { label: "FPI" })).toBe("Qué significa «FPI»");
    expect(ES["players.analysisNote"]).toMatch(/^«\{next5\}» muestra/);
    const { clubInSentence } = await import("@/lib/club-in-sentence");
    expect(t("roundPreview.pickAway", { club: clubInSentence("Barcelona") })).toBe("en la pista del Barcelona");
    expect(t("game.vs", { club: clubInSentence("Virtus") })).toBe("contra la Virtus");
  });

  it("call the top percentile band one of the league's best, not the best, and the site one fan's", () => {
    expect([ES["pct.grade.best"], ES["pct.legend.best"]]).toEqual(["de los mejores de la liga", "De los mejores de la liga"]);
    expect(ES["footer.legal"]).toMatch(/^Web no oficial hecha por un aficionado\. /);
  });

  it("put a comma between a day and its time, as the full tip-off does", async () => {
    const { t } = await import("@/lib/text");
    const { formatDay, formatClock } = await import("@/lib/fixtures");
    const iso = "2026-12-11T19:15:00Z";
    expect(t("changes.when", { day: formatDay(iso, "Europe/Madrid"), time: formatClock(iso, "Europe/Madrid") })).toBe("vie, 11 dic, 20:15");
    expect(ES["glossary.own"]).toBe("El FPI y las columnas «Hit 1×» y «Hit 1.5×» son medidas propias de Euro Fantasy Hoops.");
  });

  it("count one game, one club and one missed game in the singular", async () => {
    const { t } = await import("@/lib/text");
    expect([t("player.kpi.highest", { count: 1 }), t("player.kpi.lowest", { count: 10 })]).toEqual(["Más alto (última jornada)", "Más bajo (últimas 10 jornadas)"]);
    expect([t("preview.games", { count: 1 }), t("preview.games", { count: 9 })]).toEqual(["1 partido", "9 partidos"]);
    expect(t("preview.gamesFirst", { count: 9, time: "jue 18:30" })).toBe("9 partidos · el primero: jue 18:30");
    expect(t("roundPreview.listedAt", { players: 2, count: 1 })).toBe("2 en la lista, de 1 club");
    expect(t("roundPreview.listedAt", { players: 30, count: 12 })).toBe("30 en la lista, de 12 clubes");
    expect([0, 1, 3].map((n) => t("mates.option", { name: "Doe", missed: n, count: n }))).toEqual([
      "Doe (0 partidos de baja)",
      "Doe (1 partido de baja)",
      "Doe (3 partidos de baja)",
    ]);
  });

  it("agree \"anotado\" with the made shots, and write a range of tip-offs as \"del jue 18:45 al vie 20:45\"", async () => {
    const { shotSummary } = await import("@/lib/shot-map");
    const shots = (made: number, three: boolean) => Array.from({ length: made }, () => ({ made: true, three }));
    expect(shotSummary([...shots(1, true), { made: false, three: false }])).toBe("2 tiros · 1 anotado · 50\u00a0% · 3 puntos");
    expect(shotSummary(shots(2, false))).toBe("2 tiros · 2 anotados · 100\u00a0% · 4 puntos");
    const { gamesSummary } = await import("@/lib/round-preview-page");
    type Games = Parameters<typeof gamesSummary>[0];
    const games = [{ date: "2026-12-10T17:45:00Z" }, { date: "2026-12-11T19:45:00Z" }] as Games;
    expect(gamesSummary(games, "Europe/Madrid")).toBe("2 partidos · del jue 18:45 al vie 20:45");
    expect(gamesSummary(games.slice(0, 1), "Europe/Madrid")).toBe("1 partido · jue, 18:45");
  });

  it("start a status's meaning after the colon in lower case", async () => {
    const { ABOUT_NOTES } = await import("@/lib/about-notes");
    const sentences = ABOUT_NOTES.find((n) => n.id === "injury-statuses")!.sentences;
    expect(sentences.length).toBeGreaterThan(3);
    for (const s of sentences) expect(s).toMatch(/: \p{Ll}/u);
  });

  it("keep the news strip's header on one line on a 390px phone: its link stays as short as English's", () => {
    // "Todos los cambios →" pushed the dashboard 29px wider than a 390px screen.
    expect(ES["news.allChanges"].length).toBeLessThanOrEqual(EN["news.allChanges"].length);
  });

  it("keep a finished round's description within the 160 characters a search result shows", async () => {
    const { t } = await import("@/lib/text");
    expect(t("meta.past.description", { round: 34 }).length).toBeLessThanOrEqual(160);
  });

  it("write countries and cities in Spanish, arenas and unknown places as the data writes them", async () => {
    const { placeName } = await import("@/lib/place-names");
    expect(["France", "Serbia", "United States of America", "Belgrade", "Munich", "Piraeus", "Atlantis"].map((name) => placeName(name))).toEqual([
      "Francia", "Serbia", "Estados Unidos", "Belgrado", "Múnich", "El Pireo", "Atlantis",
    ]);
    expect(placeName("France", "en")).toBe("France");
    const { clubPageProps } = await import("@/lib/club-page");
    const barcelona = clubPageProps(data, "BAR", () => null)!.header;
    expect(barcelona.place).toBe("Barcelona, España");
    expect(barcelona.arena).toBe(data.clubPages.clubs.BAR.arena);
  });

  it("name a player's injury in his description with the Spanish list's words, never the source's English", async () => {
    const { playerMeta } = await import("@/lib/page-meta");
    const player = data.players.find((p) => p.slug === "alberto-abalde")!;
    const withReason = (reason: NoteParts["reason"], type: string) => {
      const copy = structuredClone(data);
      const entry = copy.injuries.entries.find((e) => e.player_code === player.code)!;
      Object.assign(entry, { status: "out", injury_type: type, note_parts: { ...entry.note_parts, reason } });
      return playerMeta(copy, player.slug)!.description;
    };
    expect(withReason({ kind: "part", part: "knee" }, "Knee")).toContain(": baja (rodilla).");
    expect(withReason({ kind: "named", injury: "meniscus" }, "Meniscus injury")).toContain(": baja (lesión de menisco).");
    expect(withReason({ kind: "written", text: "Calf strain" }, "Calf strain")).toContain(": baja (distensión en el gemelo).");
    const written = withReason({ kind: "written", text: "Sore toe after a dunk" }, "Sore toe after a dunk");
    expect(written).toContain(": baja.");
    expect(written).not.toMatch(/sore|dunk|baja \(/i);
    expect(playerMeta(data, "alberto-abalde")!.description).toMatch(/^Alberto Abalde \(Real Madrid, alero\): baja \(dedo del pie\)\. /);
  });

  it("write injury notes in Spanish from the same parts as English, the owner's and the source's words as written", async () => {
    const { noteText } = await import("@/lib/injury-note");
    expect(Object.fromEntries(NOTE_CASES.map((c) => [c.name, noteText(c.parts as NoteParts)]))).toEqual(ES_NOTES);
  });

  it("say a span of months a player is not back before with \"o\", never \"antes de enero a febrero\"", async () => {
    const { noteText } = await import("@/lib/injury-note");
    const base = NOTE_CASES.find((c) => c.name === "not before a month")!.parts as NoteParts;
    const period = (from: number, to: number, year: number) => ({ from: { part: null, month: from, year }, to: { part: null, month: to, year } });
    expect(noteText({ ...base, return: { ...base.return!, period: period(1, 2, 2027) } })).toBe(
      "Baja para la jornada 16. No se espera su regreso antes de enero o febrero de 2027.",
    );
    // "o" before an o sound is "u".
    expect(noteText({ ...base, return: { ...base.return!, period: period(9, 10, 2027) } })).toBe(
      "Baja para la jornada 16. No se espera su regreso antes de septiembre u octubre de 2027.",
    );
  });

  it("name each part of a mixed round list, and the rounds an award was won in", async () => {
    const { noteText, appliesText } = await import("@/lib/injury-note");
    const base = NOTE_CASES.find((c) => c.name === "a run of rounds")!.parts as NoteParts;
    expect(noteText({ ...base, rounds: [16, 17, 18, 20] })).toBe("Baja para las jornadas 16–18 y 20.");
    expect(noteText({ ...base, rounds: [10, 12, 13, 16] })).toBe("Baja para las jornadas 10, 12–13 y 16.");
    expect(appliesText({ kind: "expected", round: 16 })).toBe("Se espera que juegue en la jornada 16");
    const { awardsCardProps } = await import("@/lib/round-awards");
    const chip = (rounds: number[]) =>
      awardsCardProps({ value_min_minutes: 10, rounds: rounds.map((round) => ({ round, awards: [{ key: "mvp" as const, winners: ["P1"], value: 30 }] })) }, "P1", "Doe", "2026-27").won[0]
        .chip;
    expect([chip([6]), chip([6, 12, 18])]).toEqual(["1× · jornada 6", "3× · jornadas 6, 12 y 18"]);
  });

  it("write the source's own injury wording in Spanish when the reviewed list has it", async () => {
    const { translatedPhrase } = await import("@/lib/injury-phrases-sr");
    expect(Object.keys(INJURY_PHRASES_ES).sort()).toEqual(Object.keys(INJURY_PHRASES_SR).sort());
    for (const phrase of Object.values(INJURY_PHRASES_ES)) {
      expect(phrase).toBe(phrase.trim());
      expect(phrase).not.toMatch(/\.$|\b(injury|left|right|strain|sprain|tear|fracture|discomfort)\b/i);
    }
    expect(translatedPhrase("  Knee   DISCOMFORT. ", "es")).toBe("molestias en la rodilla");
    expect(translatedPhrase("Left ankle sprain", "es")).toBe("esguince en el tobillo izquierdo");
    expect(translatedPhrase("Sore toe after a dunk", "es")).toBeNull();
  });
});

/** Each case of tests/fixtures/injury-notes.json (the export's English notes) as the Spanish pages write it. */
const ES_NOTES: Record<string, string> = {
  "body part from the source's words": "Lesión en el tobillo. Baja para la jornada 16.",
  "injury with no body part": "Lesión. Baja para la jornada 16.",
  "body part as the source's injury field": "Rodilla. Duda para la jornada 16.",
  "our label for a named injury": "Rotura del ligamento cruzado anterior. Baja para la jornada 16.",
  "the source's own wording": "Plantar fasciitis. Baja para la jornada 16.",
  "illness": "Enfermedad. Decisión de última hora para la jornada 15.",
  "coach's decision": "Decisión técnica. Se espera que juegue en la jornada 15.",
  "personal reasons": "Motivos personales. Baja para la jornada 16.",
  "family reasons": "Motivos familiares. Duda para la jornada 16.",
  "rest": "Descanso. Baja para la jornada 16.",
  "suspension": "Sanción. Baja para las jornadas 16–17.",
  "no reason, out": "Baja para la jornada 16.",
  "no reason, on the report": "Figura en el parte de lesiones de la jornada 16. Sin más detalles.",
  "no reason, on the report with a comment": "Figura en el parte de lesiones de la jornada 16.",
  "not in the squad": "No convocado para la jornada 15. No se ha dado ningún motivo.",
  "a run of rounds": "Baja para las jornadas 16–18.",
  "rounds broken by a moved game": "Baja para las jornadas 16–22, 24 y 23.",
  "two rounds": "Duda para las jornadas 16 y 18.",
  "open-ended with no return": "Lesión en el tendón de Aquiles. Baja sin fecha de regreso.",
  "open-ended with a return": "Baja para la jornada 16. Se espera su regreso en la jornada 18.",
  "fantasy game's Out": "Lesión en el gemelo. Baja para la jornada 16. El juego fantasy lo da como baja.",
  "season over": "Lesión en la rodilla. Baja para el resto de la temporada.",
  "season over while doubtful": "Duda para la jornada 16. Baja para el resto de la temporada.",
  "owner's note": "Rested after a long trip. Se espera su regreso el 7 de diciembre. El juego fantasy lo da como baja.",
  "owner's note, season over": "Surgery on Monday. Baja para el resto de la temporada.",
  "return day": "Baja para la jornada 16. Se espera su regreso el 7 de diciembre.",
  "return day next year": "Baja para la jornada 16. Se espera su regreso el 2 de enero de 2027.",
  "return day in September": "Baja para la jornada 16. Se espera su regreso el 5 de septiembre de 2027.",
  "return round": "Baja para la jornada 16. Se espera su regreso en la jornada 18.",
  "return round the status is for": "Duda para la jornada 16.",
  "return rounds": "Baja para la jornada 16. Se espera su regreso entre las jornadas 19 y 21.",
  "return round at the earliest": "Baja para la jornada 16. Se espera su regreso, como pronto, en la jornada 21.",
  "late in a month": "Baja para la jornada 16. Se espera su regreso a finales de enero de 2027.",
  "end of a month": "Baja para la jornada 16. Se espera su regreso a finales de abril de 2027.",
  "between two parts of months": "Baja para la jornada 16. Se espera su regreso entre mediados de febrero y mediados de marzo de 2027.",
  "between months of two years": "Baja para la jornada 16. Se espera su regreso entre diciembre de 2026 y principios de enero de 2027.",
  "not before a month": "Baja para la jornada 16. No se espera su regreso antes de febrero de 2027.",
  "a month after the last game": "Baja para la jornada 16. Se espera su regreso en junio de 2027, después del último partido del club.",
  "a length with a range of days": "Baja para la jornada 16. Baja de 2–3 semanas desde el 26 de noviembre: regreso entre el 10 de diciembre y el 17 de diciembre.",
  "about a length": "Baja para la jornada 16. Baja de aproximadamente 1 mes desde el 2 de diciembre: regreso hacia el 2 de enero de 2027.",
  "up to a length": "Baja para la jornada 16. Baja de hasta 3 meses desde el 6 de noviembre: regreso como muy tarde el 6 de febrero de 2027.",
  "a length after the last game":
    "Baja para la jornada 16. Baja de 6 meses desde el 8 de diciembre: regreso hacia el 8 de junio de 2027, después del último partido del club.",
  "a length with no day to count from": "Baja para la jornada 16. Tiempo de baja: varios meses.",
  "a single day of length": "Decisión de última hora para la jornada 16. Tiempo de baja: 1 día.",
  "return day after the last game": "Baja para la jornada 16. Se espera su regreso el 5 de julio de 2027, después del último partido del club.",
};

describe("the English build", () => {
  it("is unchanged: lang=en, plain addresses, English words", async () => {
    vi.resetModules();
    const Layout = (await import("@/app/(site)/layout")).default as ComponentType<{ children: ReactNode }>;
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(createElement(Layout, null, null)), "text/html");
    expect(doc.documentElement.getAttribute("lang")).toBe("en");
    const links = [...doc.querySelectorAll("a[href^='/']")].filter((a) => !a.closest(".langmenu")).map((a) => a.getAttribute("href")!);
    expect(links.filter((href) => href.startsWith("/es/"))).toEqual([]);
    expect(doc.querySelector("footer")?.textContent).toContain(EN["footer.legal"]);
  });
});
