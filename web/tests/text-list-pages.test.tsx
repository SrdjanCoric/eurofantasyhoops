import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { appliesText, firstSentence, noteSentences, noteText } from "@/lib/injury-note";
import { stageText } from "@/lib/match-page";
import { dataTerms } from "@/lib/never-translate";
import type { NoteParts } from "@/lib/site-data";
import { readSiteData } from "@/lib/site-data";
import { leftovers, markedList, unlisted } from "@/lib/text-guard";
import NOTE_CASES from "./fixtures/injury-notes.json";

vi.mock("next/navigation", () => ({ usePathname: () => "/", notFound: () => { throw new Error("not found"); } }));

// ---------------------------------------------------------------------------------------------------
// Text that the site data gives as parts reads, in English, word for word as the export wrote it.

describe("injury notes written from their parts", () => {
  // The cases tests/test_injury_note_parts.py checks against the export's own English note.
  it.each(NOTE_CASES.map((c) => [c.name, c] as const))("%s", (_, c) => {
    expect(noteText(c.parts as NoteParts)).toBe(c.note);
  });

  it("writes every sample entry's note as the export wrote it", () => {
    for (const e of data.injuries.entries) expect(noteText(e.note_parts)).toBe(e.note);
  });

  it("keeps the owner's note and the source's wording as written pieces", () => {
    const owner = NOTE_CASES.find((c) => c.name === "owner's note")!.parts as NoteParts;
    const source = NOTE_CASES.find((c) => c.name === "the source's own wording")!.parts as NoteParts;
    expect(noteSentences(owner)[0]).toEqual([{ written: "Rested after a long trip." }]);
    expect(noteSentences(source)[0]).toEqual([{ written: "Plantar fasciitis" }, "."]);
    expect(firstSentence(source)).toBe("Plantar fasciitis");
  });
});

describe("labels written from their parts", () => {
  it("says which round a club's entry applies to", () => {
    expect(appliesText({ kind: "season_over", round: 16 })).toBe("Rest of the season");
    expect(appliesText({ kind: "expected", round: 16 })).toBe("Expected in round 16");
    expect(appliesText({ kind: "round", round: 16 })).toBe("Applies to R16");
  });

  it("names a game's round in the regular season and its phase otherwise", () => {
    expect([stageText("RS", 15), stageText("RS", 15, true)]).toEqual(["Round 15", "R15"]);
    expect(["PI", "PO", "FF", "TS"].map((phase) => stageText(phase, 3))).toEqual(["Play-in", "Playoffs", "Final Four", "TS"]);
  });
});

// ---------------------------------------------------------------------------------------------------
// Every built page takes its words from the text list: rendered with each English entry wrapped in
// ⟦ ⟧, nothing a visitor reads is left outside the marks except data (names and codes, numbers),
// the never-translated terms, day and month names from lib/format-language, and text the page marks
// as written by a source or the owner.

type Meta = { title?: unknown; description?: unknown };
type Route = { default: (props: never) => ReactNode | Promise<ReactNode>; metadata?: Meta; generateMetadata?: (props: never) => Promise<Meta>; generateStaticParams?: () => Promise<Record<string, string>[]> };

const ROUTES: Record<string, () => Promise<unknown>> = {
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

async function html(node: ReactNode | Promise<ReactNode>): Promise<string> {
  // A server component returns an element (or a promise of one); render what it gives.
  const resolved = await node;
  return renderToStaticMarkup(isValidElement(resolved) ? resolved : <>{resolved}</>);
}

async function pageLeftovers(route: Route, params?: Record<string, string>): Promise<string[]> {
  const props = (params ? { params: Promise.resolve(params) } : {}) as never;
  const meta = route.generateMetadata ? await route.generateMetadata(props) : (route.metadata ?? {});
  const found = [meta.title, meta.description]
    .filter((v): v is string => typeof v === "string")
    .flatMap((v) => (unlisted(v, fromData) ? [`metadata "${v}" → ${unlisted(v, fromData)}`] : []));
  const doc = new DOMParser().parseFromString(await html(route.default(props)), "text/html");
  return found.concat(leftovers(doc.body, fromData));
}

describe("every built page takes its words from the text list", () => {
  const routes: Record<string, Route> = {};

  beforeAll(async () => {
    vi.resetModules();
    const mark = async (original: () => Promise<{ EN: Record<string, unknown> }>) => ({ EN: markedList((await original()).EN) });
    vi.doMock("@/lib/text-en.ts", mark);
    vi.doMock("@/lib/text-en", mark);
    for (const [path, load] of Object.entries(ROUTES)) routes[path] = (await load()) as Route;
  }, 120_000);

  for (const path of Object.keys(ROUTES)) {
    it(`leaves nothing unlisted on ${path}`, async () => {
      const route = routes[path];
      const all = route.generateStaticParams ? await route.generateStaticParams() : [undefined];
      const found = new Map<string, string>();
      for (const params of all) {
        for (const left of await pageLeftovers(route, params)) if (!found.has(left)) found.set(left, JSON.stringify(params ?? {}));
      }
      expect([...found].map(([left, where]) => `${where} ${left}`)).toEqual([]);
    }, 600_000);
  }
});
