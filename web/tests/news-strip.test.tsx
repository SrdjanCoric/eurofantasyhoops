import { readFileSync } from "node:fs";
import path from "node:path";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import Ajv2020 from "ajv/dist/2020.js";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/(site)/page";
import LatestNews from "@/components/LatestNews";
import NewsStrip from "@/components/NewsStrip";
import { newsLookups, type NewsFeed } from "@/lib/news-strip";
import { readSiteData, type NewsItem, type Player } from "@/lib/site-data";

// The visitor's own time zone for this file: far from Central Europe, so the two cannot agree.
const before = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Asia/Tokyo";
});
afterAll(() => {
  process.env.TZ = before;
});

const fetchFeed = vi.fn();
beforeEach(() => {
  fetchFeed.mockReset();
  fetchFeed.mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", fetchFeed);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const data = readSiteData();
const [jackson, mirotic, valanciunas] = data.players;
const withThumb: Player = { ...jackson, thumb_file: "players/thumbs/000229.webp" };
const image = (file: string | null) => (file === null ? null : `/${file}`);
const lookups = newsLookups({ players: [withThumb, mirotic, valanciunas], clubs: data.clubs }, image);
const abbr = (club: string) => data.clubs.find((c) => c.code === club)!.fantasy_code;

const SOURCE = { name: "BasketNews", url: "https://basketnews.com/news-1.html" };

/** An item as news.json carries it; every fixture is checked against news.schema.json below. */
function item(over: Partial<NewsItem> & Pick<NewsItem, "seen_at" | "player_code">): NewsItem {
  const player = data.players.find((p) => p.code === over.player_code);
  return {
    id: `${over.seen_at.replace(/[-:]/g, "")}-${over.player_code}`,
    player_name: player?.name ?? "Gone Player",
    club: player?.club ?? "ASV",
    from: "fit",
    to: "out",
    kind: "new",
    big: true,
    round: 16,
    reason: "injury",
    injury_type: "Knee",
    note: "Knee injury. Out of round 16.",
    // The note as written: the parts path has its own tests.
    note_parts: null,
    source: SOURCE,
    image: null,
    post_text: "A post line.",
    page_url: null,
    ...over,
  };
}

const BUILT_AT = Date.parse("2026-12-06T12:00:00Z");
const NEW_OUT = item({ seen_at: "2026-12-06T10:00:00Z", player_code: jackson.code });
const NOW_GTD = item({
  seen_at: "2026-12-06T08:00:00Z",
  player_code: mirotic.code,
  from: "out",
  to: "gtd",
  kind: "now",
  big: false,
  note: "Rib injury. Game-time decision for round 16.",
  source: { name: "Fantasy game", url: null },
});
const BACK = item({
  seen_at: "2026-12-05T20:00:00Z",
  player_code: valanciunas.code,
  from: "out",
  to: "fit",
  kind: "back",
  big: true,
  round: null,
  reason: null,
  injury_type: null,
  note: null,
});
const OLD = item({ seen_at: "2026-12-04T11:00:00Z", player_code: valanciunas.code, from: "fit", to: "doubtful", big: true });

const feed = (items: NewsItem[], generated_at = "2026-12-06T11:00:00Z"): NewsFeed => ({ generated_at, items });

const schema = JSON.parse(readFileSync(path.resolve("..", "schemas", "site-data", "news.schema.json"), "utf8"));
const validNews = new Ajv2020().compile(schema);

it("checks the fixtures against news.schema.json", () => {
  const all = [NEW_OUT, NOW_GTD, BACK, OLD];
  expect(validNews({ generated_at: "2026-12-06T11:00:00Z", statuses: {}, items: all }), JSON.stringify(validNews.errors)).toBe(true);
});

const built = (items: NewsItem[], builtAt = BUILT_AT) => {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<NewsStrip feed={feed(items)} builtAt={builtAt} lookups={lookups} />);
  return host;
};
const cards = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLElement>("li.ni"));

/** Render as the browser does once loaded, with the visitor's clock at `now`. */
async function loaded(items: NewsItem[], now: string, builtAt = BUILT_AT, generated_at?: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(now));
  const view = render(<NewsStrip feed={feed(items, generated_at)} builtAt={builtAt} lookups={lookups} />);
  await act(async () => {});
  return view;
}

describe("the built strip", () => {
  it("shows the items seen within 48 hours of the build, newest first", () => {
    const root = built([BACK, OLD, NEW_OUT, NOW_GTD]);
    expect(cards(root).map((li) => li.dataset.id)).toEqual([NEW_OUT.id, NOW_GTD.id, BACK.id]);
    expect(root.querySelector("section")).toHaveAttribute("aria-label", "Latest news");
    expect(root.querySelector("h2")).toHaveTextContent("Latest news");
  });

  it("dates each item in Central European time, with its round", () => {
    const [first, , back] = cards(built([NEW_OUT, NOW_GTD, BACK]));
    expect(first.querySelector("time")).toHaveTextContent(/^Sun 6 Dec 11:00$/);
    expect(first.querySelector("time")).toHaveAttribute("datetime", NEW_OUT.seen_at);
    expect(first.querySelector(".ni-rd")).toHaveTextContent(/^R16$/);
    expect(back.querySelector(".ni-rd")).toBeNull();
  });

  it("names the player with his thumbnail and page, and the item's club with its crest and code", () => {
    const [first, second] = cards(built([NEW_OUT, NOW_GTD]));
    const name = within(first).getByRole("link", { name: jackson.name });
    expect(name).toHaveAttribute("href", `/player/${jackson.slug}/`);
    expect(first.querySelector("img.av")).toHaveAttribute("src", "/players/thumbs/000229.webp");
    expect(first.querySelector(".ni-club")!.lastChild).toHaveProperty("textContent", abbr(NEW_OUT.club));
    expect(first.querySelector(".ni-club .crest")).not.toBeNull();
    expect(second.querySelector(".av.ph")).toHaveTextContent("NM");
  });

  it("shows the stored name as plain text with initials when the player is no longer in players.json", () => {
    const gone = item({ seen_at: "2026-12-06T09:00:00Z", player_code: "999999", player_name: "Gone Player", club: "ASV" });
    const [li] = cards(built([gone]));
    expect(within(li).queryByRole("link", { name: "Gone Player" })).toBeNull();
    expect(li.querySelector(".ni-name")).toHaveTextContent("Gone Player");
    expect(li.querySelector(".av.ph")).toHaveTextContent("GP");
    expect(li.querySelector(".ni-club")).toHaveTextContent(abbr("ASV"));
  });

  it("shows the old tag faded, an arrow, and the new tag", () => {
    const [first, second, back] = cards(built([NEW_OUT, NOW_GTD, BACK]));
    const tags = (li: HTMLElement) => Array.from(li.querySelectorAll(".ni-chg .pill")).map((p) => [p.textContent, p.className]);
    expect(tags(first)).toEqual([["Available", "pill st-avail was"], ["Out", "pill st-out"]]);
    expect(tags(second)).toEqual([["Out", "pill st-out was"], ["Game-time decision", "pill st-gtd"]]);
    expect(tags(back)).toEqual([["Out", "pill st-out was"], ["Back", "pill st-back"]]);
    expect(first.querySelector(".ni-chg")).toHaveAttribute("aria-label", "Available to Out");
  });

  it("labels the other old statuses as the injury report does", () => {
    const from = (status: NewsItem["from"]) => item({ seen_at: "2026-12-06T09:00:00Z", player_code: jackson.code, from: status, to: "doubtful" });
    const olds = (["expected", "unknown", "not_in_squad"] as const).map(
      (status) => cards(built([from(status)]))[0].querySelector(".ni-chg .pill.was")!.textContent,
    );
    expect(olds).toEqual(["Expected", "Uncertain", "Not in squad"]);
  });

  it("gives the note and a Source link, or the source name alone without a link", () => {
    const [first, second, back] = cards(built([NEW_OUT, NOW_GTD, BACK]));
    expect(first.querySelector(".ni-why")).toHaveTextContent(/^Knee injury\. Out of round 16\. Source$/);
    const source = within(first).getByRole("link", { name: "Source" });
    expect(source).toHaveAttribute("href", SOURCE.url);
    expect(source).toHaveAttribute("target", "_blank");
    expect(source).toHaveAttribute("rel", "noopener");
    expect(second.querySelector(".ni-why")).toHaveTextContent(/Game-time decision for round 16\. Fantasy game$/);
    expect(within(second).queryByRole("link", { name: /Source|Fantasy game/ })).toBeNull();
    expect(back.querySelector(".ni-why")).toHaveTextContent(/^No longer on the injury report\. Source$/);
  });

  it("keeps the Source link outside the two-line clamp so a long note cannot hide it", () => {
    const why = cards(built([NEW_OUT]))[0].querySelector(".ni-why")!;
    const link = why.querySelector("a.ni-src")!;
    expect(why.querySelector(".ni-note")).not.toBeNull();
    expect(link.closest(".ni-note")).toBeNull();
  });

  it("marks big items going to Out, Doubtful or Game-time decision red, big Back items green, and leaves others plain", () => {
    const bigGtd = item({ seen_at: "2026-12-06T09:00:00Z", player_code: jackson.code, from: "fit", to: "gtd" });
    const smallBack = item({ seen_at: "2026-12-06T07:00:00Z", player_code: mirotic.code, from: "doubtful", to: "expected", kind: "back", big: false });
    const classes = cards(built([NEW_OUT, NOW_GTD, BACK, bigGtd, smallBack])).map((li) => li.className);
    expect(classes).toEqual(["ni big k-alert", "ni big k-alert", "ni", "ni", "ni big k-back"]);
  });

  it("links to all changes on the injury report", () => {
    const root = built([NEW_OUT]);
    const links = within(root).getAllByRole("link", { name: "All changes →" });
    expect(links.length).toBeGreaterThan(0);
    links.forEach((a) => expect(a).toHaveAttribute("href", "/injuries/#changes"));
  });
});

const many = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    item({ seen_at: new Date(BUILT_AT - (i + 1) * 3_600_000).toISOString().replace(/\.000Z$/, "Z"), player_code: data.players[i].code }),
  );

describe("the desktop row", () => {
  it("shows up to 5 items and a last card counting the rest", () => {
    const root = built(many(8));
    expect(cards(root)).toHaveLength(5);
    const more = root.querySelector("li.ni-more a")!;
    expect(more).toHaveAttribute("href", "/injuries/#changes");
    expect(more).toHaveTextContent(/^\+3 more.*All changes →$/);
  });

  it("has no last card with 5 items or fewer", () => {
    const root = built(many(5));
    expect(cards(root)).toHaveLength(5);
    expect(root.querySelector("li.ni-more")).toBeNull();
  });
});

describe("the strip once loaded", () => {
  it("shows how long ago each item was seen, with the exact time in the visitor's zone on hover", async () => {
    const { container } = await loaded([NEW_OUT, NOW_GTD], "2026-12-06T12:00:00Z");
    const [first, second] = cards(container);
    expect(first.querySelector("time")).toHaveTextContent(/^2 hours ago$/);
    expect(first.querySelector("time")).toHaveAttribute("title", "Sun 6 Dec 19:00");
    expect(second.querySelector("time")).toHaveTextContent(/^4 hours ago$/);
  });

  it("applies the 48 hours to the visitor's clock: older items and the +N more count follow it", async () => {
    const { container } = await loaded([...many(7)], "2026-12-08T08:30:00Z");
    // Seen 1 to 7 hours before the build; 45.5 to 51.5 hours before the visitor's clock.
    expect(cards(container)).toHaveLength(3);
    expect(container.querySelector("li.ni-more")).toBeNull();
  });

  it("shows the empty state when the visitor's clock has passed every item", async () => {
    const { container } = await loaded([NEW_OUT], "2026-12-09T12:00:00Z");
    expect(cards(container)).toHaveLength(0);
    expect(container.querySelector(".news-empty")).toHaveTextContent("No status changes in the last 48 hours.");
  });
});

describe("the strip on a phone", () => {
  it("folds to one line: the count of the 48 hours, and the newest item's thumbnail, name and new tag", async () => {
    const { container } = await loaded([NEW_OUT, NOW_GTD, BACK], "2026-12-06T12:00:00Z");
    const bar = container.querySelector<HTMLButtonElement>("button.news-bar")!;
    expect(bar.querySelector(".nb-txt")).toHaveTextContent(/^3 status changes · last 48 h$/);
    expect(bar.querySelector(".nb-last img.av")).toHaveAttribute("src", "/players/thumbs/000229.webp");
    expect(bar.querySelector(".nb-nm")).toHaveTextContent(jackson.name);
    expect(bar.querySelector(".nb-last .pill")).toHaveTextContent(/^Out$/);
    expect(bar).toHaveAttribute("aria-expanded", "false");
    expect(bar).toHaveAttribute("aria-controls", container.querySelector("ol.news-row")!.id);
  });

  it("says 1 status change for one item", async () => {
    const { container } = await loaded([NEW_OUT], "2026-12-06T12:00:00Z");
    expect(container.querySelector(".nb-txt")).toHaveTextContent(/^1 status change · last 48 h$/);
  });

  it("opens the stacked list on a tap and folds it on the next", async () => {
    const { container } = await loaded([NEW_OUT, NOW_GTD], "2026-12-06T12:00:00Z");
    const section = container.querySelector("section.news")!;
    const bar = container.querySelector("button.news-bar")!;
    expect(section).not.toHaveClass("open");
    fireEvent.click(bar);
    expect(section).toHaveClass("open");
    expect(bar).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(bar);
    expect(section).not.toHaveClass("open");
    expect(bar).toHaveAttribute("aria-expanded", "false");
  });
});

describe("the live feed", () => {
  const answer = (body: unknown) => fetchFeed.mockResolvedValue({ ok: true, json: async () => body });

  it("fetches /data/news.json past the browser cache", async () => {
    await loaded([NEW_OUT], "2026-12-06T12:00:00Z");
    expect(fetchFeed).toHaveBeenCalledWith("/data/news.json", { cache: "no-store" });
  });

  it("redraws the strip from a newer file", async () => {
    const fresh = item({ seen_at: "2026-12-06T13:00:00Z", player_code: mirotic.code, from: "fit", to: "doubtful" });
    answer({ generated_at: "2026-12-06T13:00:00Z", statuses: {}, items: [fresh, NEW_OUT] });
    const { container } = await loaded([NEW_OUT], "2026-12-06T13:30:00Z");
    expect(cards(container).map((li) => li.dataset.id)).toEqual([fresh.id, NEW_OUT.id]);
  });

  it("keeps the built items when the file is not newer", async () => {
    const stale = item({ seen_at: "2026-12-06T09:00:00Z", player_code: mirotic.code });
    answer({ generated_at: "2026-12-06T11:00:00Z", statuses: {}, items: [stale] });
    const { container } = await loaded([NEW_OUT], "2026-12-06T12:00:00Z");
    expect(cards(container).map((li) => li.dataset.id)).toEqual([NEW_OUT.id]);
  });

  it("keeps the built items silently when the fetch fails or answers with an error", async () => {
    const failed = await loaded([NEW_OUT], "2026-12-06T12:00:00Z");
    expect(cards(failed.container).map((li) => li.dataset.id)).toEqual([NEW_OUT.id]);
    failed.unmount();
    fetchFeed.mockResolvedValue({ ok: false, json: async () => ({}) });
    const refused = await loaded([NEW_OUT], "2026-12-06T12:00:00Z");
    expect(cards(refused.container).map((li) => li.dataset.id)).toEqual([NEW_OUT.id]);
  });
});

describe("the empty strip", () => {
  it("says there were no changes and when the feed was last checked, with the All changes link", () => {
    const root = built([OLD]);
    const empty = root.querySelector(".news-empty")!;
    expect(empty).toHaveTextContent(/^No status changes in the last 48 hours\. Last checked Sun 6 Dec 12:00\.$/);
    expect(root.querySelector("section.news")).toHaveClass("is-empty");
    expect(root.querySelector("button.news-bar")).toBeNull();
    expect(within(root).getByRole("link", { name: "All changes →" })).toHaveAttribute("href", "/injuries/#changes");
  });

  it("shows the last check as a relative time once loaded", async () => {
    const { container } = await loaded([], "2026-12-06T14:00:00Z");
    const time = container.querySelector(".news-empty time")!;
    expect(time).toHaveTextContent(/^3 hours ago$/);
    expect(time).toHaveAttribute("title", "Sun 6 Dec 20:00");
  });
});

describe("the dashboard", () => {
  it("builds the strip from the site data: the sample feed has no items, so it shows the empty state", () => {
    const html = renderToStaticMarkup(<LatestNews />);
    expect(html).toContain("No status changes in the last 48 hours.");
    expect(html).toMatch(new RegExp(`datetime="${data.news.generated_at}"`, "i"));
  });

  it("puts the strip above every other card", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(<Home />);
    expect(host.firstElementChild).toHaveClass("news");
  });
});
