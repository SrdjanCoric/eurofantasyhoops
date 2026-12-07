import { readFileSync } from "node:fs";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import RootLayout from "@/app/(site)/layout";
import GlobalNotFound from "@/app/global-not-found";
import { dynamic, GET } from "@/app/news.xml/route";
import { newsRss, RSS_PATH } from "@/lib/news-rss";
import type { NewsItem, SiteData } from "@/lib/site-data";
import { sampleData } from "./standings-helpers";

vi.mock("next/navigation", () => ({ usePathname: () => "/injuries/" }));

const data = sampleData();
const [first, second, third] = data.players;
const abbr = (club: string) => data.clubs.find((c) => c.code === club)!.fantasy_code;
const SOURCE = { name: "BasketNews", url: "https://basketnews.com/news-1.html" };

/** An item as news.json carries it; every fixture is checked against news.schema.json below. */
function item(over: Partial<NewsItem> & Pick<NewsItem, "seen_at" | "player_code">): NewsItem {
  const player = data.players.find((p) => p.code === over.player_code);
  return {
    id: `${over.seen_at.replace(/[-:]/g, "")}-${over.player_code}`,
    player_name: player?.name ?? "Gone Player",
    club: player?.club ?? first.club,
    from: "fit",
    to: "out",
    kind: "new",
    big: true,
    round: 17,
    reason: "injury",
    injury_type: "Knee",
    note: "Knee injury. Out of round 17.",
    // The note as written: the parts path has its own tests.
    note_parts: null,
    source: SOURCE,
    image: null,
    post_text: "A post line.",
    page_url: null,
    ...over,
  };
}

const NEW_OUT = item({ seen_at: "2026-12-06T10:00:00Z", player_code: first.code });
const NOW_GTD = item({
  seen_at: "2026-12-06T08:00:00Z",
  player_code: second.code,
  from: "out",
  to: "gtd",
  kind: "now",
  big: false,
  note: "Rib injury & back <tightness>.",
  source: { name: "Fantasy game", url: null },
});
const BACK = item({
  seen_at: "2026-12-05T20:00:00Z",
  player_code: third.code,
  from: "out",
  to: "fit",
  kind: "back",
  round: null,
  reason: null,
  injury_type: null,
  note: null,
});
// No longer in players.json: the item's own name and club stand in.
const GONE = item({ seen_at: "2026-12-04T09:00:00Z", player_code: "P999999", player_name: "Gone Player", to: "doubtful", round: 15 });

const schema = JSON.parse(readFileSync(path.resolve("..", "schemas", "site-data", "news.schema.json"), "utf8"));
const validNews = new Ajv2020().compile(schema);

it("checks the fixtures against news.schema.json", () => {
  const all = [NEW_OUT, NOW_GTD, BACK, GONE];
  expect(validNews({ generated_at: "2026-12-06T11:00:00Z", statuses: {}, items: all }), JSON.stringify(validNews.errors)).toBe(true);
});

const withNews = (items: NewsItem[]): SiteData => ({ ...data, news: { generated_at: "2026-12-06T11:00:00Z", items } });

/** The feed parsed as XML; a parse error fails the test. */
function parsed(xml: string): Document {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  return doc;
}

const text = (el: Element, tag: string) => el.querySelector(tag)?.textContent ?? null;

describe("the RSS feed of status changes", () => {
  it("is an RSS 2.0 document with the channel's title, link to the Changes tab and a description", () => {
    const xml = newsRss(withNews([NEW_OUT]));
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    const doc = parsed(xml);
    const rss = doc.documentElement;
    expect([rss.tagName, rss.getAttribute("version")]).toEqual(["rss", "2.0"]);
    const channel = rss.querySelector(":scope > channel")!;
    expect(text(channel, ":scope > title")).toBe("Euro Fantasy Hoops: injury status changes");
    expect(text(channel, ":scope > link")).toBe("https://eurofantasyhoops.com/injuries/#changes");
    const description = text(channel, ":scope > description")!;
    expect(description.trim()).not.toBe("");
    expect(description).not.toContain("\n");
  });

  it("has one item per news.json item, newest first", () => {
    const doc = parsed(newsRss(withNews([BACK, NEW_OUT, GONE, NOW_GTD])));
    expect([...doc.querySelectorAll("item > guid")].map((g) => g.textContent)).toEqual([NEW_OUT.id, NOW_GTD.id, BACK.id, GONE.id]);
  });

  it("titles an item with the stored name, the fantasy club code, the new tag and the round", () => {
    const doc = parsed(newsRss(withNews([NEW_OUT, NOW_GTD, BACK, GONE])));
    expect([...doc.querySelectorAll("item > title")].map((t) => t.textContent)).toEqual([
      `${first.name} (${abbr(first.club)}): Out — round 17`,
      `${second.name} (${abbr(second.club)}): Game-time decision — round 17`,
      `${third.name} (${abbr(third.club)}): Back`,
      `Gone Player (${abbr(first.club)}): Doubtful — round 15`,
    ]);
  });

  it("uses the item's stored name even when players.json now spells it differently", () => {
    const renamed = { ...NEW_OUT, player_name: "Stored Name" };
    const doc = parsed(newsRss(withNews([renamed])));
    expect(text(doc.querySelector("item")!, "title")).toBe(`Stored Name (${abbr(first.club)}): Out — round 17`);
  });

  it("describes an item with its note and its source, and a Back item with no note as off the report", () => {
    const doc = parsed(newsRss(withNews([NEW_OUT, NOW_GTD, BACK])));
    expect([...doc.querySelectorAll("item > description")].map((d) => d.textContent)).toEqual([
      "Knee injury. Out of round 17. Source: BasketNews",
      "Rib injury & back <tightness>. Source: Fantasy game",
      "No longer on the injury report. Source: BasketNews",
    ]);
  });

  it("links to the player's page, or to the Changes tab when he is no longer in players.json", () => {
    const doc = parsed(newsRss(withNews([NEW_OUT, GONE])));
    expect([...doc.querySelectorAll("item > link")].map((l) => l.textContent)).toEqual([
      `https://eurofantasyhoops.com/player/${first.slug}/`,
      "https://eurofantasyhoops.com/injuries/#changes",
    ]);
  });

  it("gives each item its id as a guid that is not a link, and seen_at as an RFC 822 pubDate", () => {
    const doc = parsed(newsRss(withNews([NEW_OUT])));
    const guid = doc.querySelector("item > guid")!;
    expect([guid.textContent, guid.getAttribute("isPermaLink")]).toEqual([NEW_OUT.id, "false"]);
    expect(text(doc.querySelector("item")!, "pubDate")).toBe("Sun, 06 Dec 2026 10:00:00 GMT");
  });

  it("escapes the characters XML reserves in the raw text", () => {
    const xml = newsRss(withNews([NOW_GTD]));
    expect(xml).toContain("Rib injury &amp; back &lt;tightness&gt;.");
  });

  it("is an empty channel when news.json has no items", () => {
    const doc = parsed(newsRss(withNews([])));
    expect(doc.querySelector("channel > title")).not.toBeNull();
    expect(doc.querySelectorAll("item")).toHaveLength(0);
  });
});

describe("the /news.xml route", () => {
  it("is written by the static export as an RSS file from the site data", async () => {
    expect(dynamic).toBe("force-static");
    const response = GET();
    expect(response.headers.get("content-type")).toBe("application/rss+xml; charset=utf-8");
    const body = await response.text();
    parsed(body);
    expect(body).toContain("<title>Euro Fantasy Hoops: injury status changes</title>");
    expect(RSS_PATH).toBe("/news.xml");
  });
});

describe("the feed's alternate link", () => {
  const ALTERNATE = 'link[rel="alternate"][type="application/rss+xml"][href="/news.xml"]';

  it("is in the head of every page of the site layout", () => {
    const host = new DOMParser().parseFromString(renderToStaticMarkup(createElement(RootLayout, null, "page")), "text/html");
    expect(host.head.querySelectorAll(ALTERNATE)).toHaveLength(1);
  });

  it("is in the head of the not-found page too", () => {
    const host = new DOMParser().parseFromString(renderToStaticMarkup(createElement(GlobalNotFound)), "text/html");
    expect(host.head.querySelectorAll(ALTERNATE)).toHaveLength(1);
  });
});
