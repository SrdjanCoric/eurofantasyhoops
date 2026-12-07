import { act, fireEvent, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import FoldPage from "@/components/FoldPage";
import InjuryPage from "@/components/InjuryPage";
import NewsStrip from "@/components/NewsStrip";
import type { InjuryPageProps } from "@/lib/injury-page";
import { newsLookups } from "@/lib/news-strip";
import type { NewsItem, SiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { ABALDE, KONE, props } from "./injuries-helpers";
import { sampleData } from "./standings-helpers";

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
  history.replaceState(null, "", "/injuries/");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const data = sampleData();
const player = (code: string) => data.players.find((p) => p.code === code)!;
const club = (code: string) => data.clubs.find((c) => c.code === code)!;
const SOURCE = { name: "BasketNews", url: "https://basketnews.com/news-1.html" };
const THIRD = data.players.find((p) => p.code !== KONE && p.code !== ABALDE)!.code;

/** An item as news.json carries it (the strip's tests check the same shape against news.schema.json). */
function item(over: Partial<NewsItem> & Pick<NewsItem, "seen_at" | "player_code">): NewsItem {
  const p = player(over.player_code);
  return {
    id: `${over.seen_at.replace(/[-:]/g, "")}-${over.player_code}`,
    player_name: p.name,
    club: p.club,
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

// Central European time: Sun 6 Dec 00:30, Sat 5 Dec 23:30, Sat 5 Dec 11:00, Thu 3 Dec 11:00.
// Tokyo:                  Sun 6 Dec 08:30, Sun 6 Dec 07:30, Sat 5 Dec 19:00, Thu 3 Dec 19:00.
const NEW_OUT = item({ seen_at: "2026-12-05T23:30:00Z", player_code: KONE });
const NOW_GTD = item({ seen_at: "2026-12-05T22:30:00Z", player_code: ABALDE, from: "out", to: "gtd", kind: "now", big: false, note: "Rib injury. Game-time decision for round 16.", source: { name: "Fantasy game", url: null } });
const BACK = item({ seen_at: "2026-12-05T10:00:00Z", player_code: THIRD, from: "out", to: "fit", kind: "back", round: null, reason: null, injury_type: null, note: null });
const NOW_OUT = item({ seen_at: "2026-12-03T10:00:00Z", player_code: ABALDE, from: "doubtful", to: "out", kind: "now", big: false });
const ALL = [NOW_OUT, BACK, NEW_OUT, NOW_GTD];

const withNews = (items: NewsItem[], generated_at = "2026-12-06T11:00:00Z") =>
  props((d: SiteData) => {
    d.news = { generated_at, items };
  });

/** The follow line: an icon-only RSS link to /news.xml (as in the mock-up), then the X link. */
function expectRssFirst(follow: Element) {
  const links = [...follow.querySelectorAll("a")];
  expect(links.map((a) => a.getAttribute("href"))).toEqual(["/news.xml", "https://x.com/EFHoops"]);
  const rss = within(follow as HTMLElement).getByRole("link", { name: "RSS feed" });
  expect(rss).toBe(links[0]);
  expect(rss).toHaveClass("fl-ic");
  expect(rss).toHaveAttribute("title", "RSS feed of status changes");
  expect(rss.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  expect(rss).not.toHaveAttribute("target");
}

const page = (p: InjuryPageProps) => (
  <FoldPage kind="injuries">
    <InjuryPage {...p} />
  </FoldPage>
);

/** The page as built: Central European time, no effects. */
function built(items: NewsItem[] = ALL) {
  fakeMedia({ width: 1280 });
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(page(withNews(items)));
  return host;
}

/** The page once loaded with the visitor's clock at `now`. */
async function loaded(items: NewsItem[] = ALL, { now = "2026-12-06T12:00:00Z", width = 1280, generated_at }: { now?: string; width?: number; generated_at?: string } = {}) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(now));
  fakeMedia({ width, reduce: true });
  const view = render(page(withNews(items, generated_at)));
  await act(async () => {});
  return view;
}

const tabs = (root: HTMLElement) => within(root.querySelector<HTMLElement>(".inj-tabs")!).getAllByRole("tab");
const changes = (root: HTMLElement) => root.querySelector<HTMLElement>("section.chg")!;
const days = (root: HTMLElement) =>
  [...changes(root).querySelectorAll<HTMLElement>(".chg-day")].filter((d) => !d.hidden).map((d) => [
    d.querySelector(".chg-dh b")!.textContent,
    d.querySelector(".chg-dh > span")!.textContent,
    [...d.querySelectorAll<HTMLElement>("li.cr")].filter((li) => !li.hidden).map((li) => li.dataset.id),
  ]);
const rows = (root: HTMLElement) => [...changes(root).querySelectorAll<HTMLElement>("li.cr")].filter((li) => !li.hidden && !li.closest("[hidden]"));
const openChanges = (root: HTMLElement) => fireEvent.click(tabs(root)[1]);

describe("the Current list · Changes switch", () => {
  it("names both tabs with their counts, and starts on the current list", async () => {
    const { container } = await loaded();
    expect(tabs(container).map((t) => [t.textContent, t.getAttribute("aria-selected")])).toEqual([
      ["Current list 121", "true"],
      ["Changes 4", "false"],
    ]);
    expect(container.querySelector("#inj-table")).toBeVisible();
    expect(changes(container)).not.toBeVisible();
  });

  it("shows the changes in place of the current list, and back again, without changing the address", async () => {
    const { container } = await loaded();
    const address = location.href;
    openChanges(container);
    expect(tabs(container).map((t) => t.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    expect(changes(container)).toBeVisible();
    expect(container.querySelector("#inj-view")).not.toBeVisible();
    expect(container.querySelector("#inj-table")).not.toBeVisible();
    fireEvent.click(tabs(container)[0]);
    expect(container.querySelector("#inj-table")).toBeVisible();
    expect(changes(container)).not.toBeVisible();
    expect(location.href).toBe(address);
  });
});

describe("the built Changes list", () => {
  it("holds every item, newest first, grouped by day in Central European time and labelled with the date", () => {
    const root = built();
    expect(changes(root)).toHaveAttribute("hidden");
    expect(days(root)).toEqual([
      ["Sun 6 Dec", "1 change", [NEW_OUT.id]],
      ["Sat 5 Dec", "2 changes", [NOW_GTD.id, BACK.id]],
      ["Thu 3 Dec", "1 change", [NOW_OUT.id]],
    ]);
    expect([...root.querySelectorAll("li.cr .cr-time time")].map((t) => t.textContent)).toEqual(["00:30", "23:30", "11:00", "11:00"]);
    expect(root.querySelector("li.cr .cr-time time")).toHaveAttribute("datetime", NEW_OUT.seen_at);
  });

  it("shows each change in the strip's item design: player, club, the two tags, note, source and round", () => {
    const [first, second, back] = [...built().querySelectorAll<HTMLElement>("li.cr")];
    const kone = player(KONE);
    expect(within(first).getByRole("link", { name: kone.name, hidden: true })).toHaveAttribute("href", `/player/${kone.slug}/`);
    expect(first.querySelector(".ni-club")).toHaveTextContent(`${club(kone.club).fantasy_code} · ${club(kone.club).short_name}`);
    expect(first.querySelector(".ni-club .crest")).not.toBeNull();
    const tags = (li: HTMLElement) => [...li.querySelectorAll(".ni-chg .pill")].map((p) => [p.textContent, p.className]);
    expect(tags(first)).toEqual([["Available", "pill st-avail was"], ["Out", "pill st-out"]]);
    expect(tags(back)).toEqual([["Out", "pill st-out was"], ["Back", "pill st-back"]]);
    expect(first.querySelector(".cr-why")).toHaveTextContent(/^Knee injury\. Out of round 16\. Source$/);
    const source = within(first).getByRole("link", { name: "Source", hidden: true });
    expect([source.getAttribute("href"), source.getAttribute("target"), source.getAttribute("rel")]).toEqual([SOURCE.url, "_blank", "noopener"]);
    expect(second.querySelector(".cr-why")).toHaveTextContent(/Game-time decision for round 16\. Fantasy game$/);
    expect(back.querySelector(".cr-why")).toHaveTextContent(/^No longer on the injury report\. Source$/);
    expect(first.querySelector(".ni-rd")).toHaveTextContent(/^R16$/);
    expect(back.querySelector(".ni-rd")).toBeNull();
  });

  it("marks each row with its kind, and big changes as the strip does", () => {
    const classes = [...built().querySelectorAll<HTMLElement>("li.cr")].map((li) => li.className);
    expect(classes).toEqual(["cr k-newout big", "cr k-other", "cr k-back big", "cr k-newout"]);
  });
});

describe("the Changes list once loaded", () => {
  it("regroups by day in the visitor's zone and calls the newest days Today and Yesterday", async () => {
    const { container } = await loaded();
    expect(days(container)).toEqual([
      ["Today", "Sun 6 Dec · 2 changes", [NEW_OUT.id, NOW_GTD.id]],
      ["Yesterday", "Sat 5 Dec · 1 change", [BACK.id]],
      ["Thu 3 Dec", "1 change", [NOW_OUT.id]],
    ]);
    expect([...container.querySelectorAll("li.cr .cr-time time")].map((t) => t.textContent)).toEqual(["08:30", "07:30", "19:00", "19:00"]);
  });

  it("says how long ago for today's changes only", async () => {
    const { container } = await loaded();
    expect([...container.querySelectorAll("li.cr")].map((li) => li.querySelector(".cr-rel")?.textContent ?? null)).toEqual([
      "12 h ago",
      "13 h ago",
      null,
      null,
    ]);
  });

  it("counts under an hour in minutes", async () => {
    const { container } = await loaded(ALL, { now: "2026-12-05T23:50:30Z" });
    expect(container.querySelector("li.cr .cr-rel")).toHaveTextContent(/^20 min ago$/);
  });

  it("labels only the dates when the newest change is older than yesterday", async () => {
    const { container } = await loaded(ALL, { now: "2026-12-09T12:00:00Z" });
    expect(days(container).map((d) => d[0])).toEqual(["Sun 6 Dec", "Sat 5 Dec", "Thu 3 Dec"]);
  });
});

describe("the filters", () => {
  const chips = (root: HTMLElement) => [...changes(root).querySelectorAll<HTMLButtonElement>(".chg-filters button")];

  it("count All, New Out (new status Out), Back and Other", async () => {
    const { container } = await loaded();
    expect(chips(container).map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      ["All 4", "true"],
      ["New Out 2", "false"],
      ["Back 1", "false"],
      ["Other 1", "false"],
    ]);
  });

  it("show only the chosen kind, dropping empty days and counting what is left in each", async () => {
    const { container } = await loaded();
    openChanges(container);
    await userEvent.click(chips(container)[1]);
    expect(days(container)).toEqual([
      ["Today", "Sun 6 Dec · 1 change", [NEW_OUT.id]],
      ["Thu 3 Dec", "1 change", [NOW_OUT.id]],
    ]);
    await userEvent.click(chips(container)[2]);
    expect(days(container)).toEqual([["Yesterday", "Sat 5 Dec · 1 change", [BACK.id]]]);
    await userEvent.click(chips(container)[3]);
    expect(days(container)).toEqual([["Today", "Sun 6 Dec · 1 change", [NOW_GTD.id]]]);
    await userEvent.click(chips(container)[0]);
    expect(rows(container)).toHaveLength(4);
  });

  it("cannot pick a kind with no changes", async () => {
    const { container } = await loaded([NEW_OUT]);
    expect(chips(container).map((b) => b.disabled)).toEqual([false, false, true, true]);
  });
});

describe("under the list", () => {
  it("gives the short key and the follow line to X", async () => {
    const { container } = await loaded();
    openChanges(container);
    const section = changes(container);
    expect(section.querySelector(".chg-foot > p.small")).toHaveTextContent(
      /^Times are when this site first saw each change\.$/,
    );
    const x = within(section).getByRole("link", { name: /Also posted on X @EFHoops/ });
    expect([x.getAttribute("href"), x.getAttribute("target"), x.getAttribute("rel")]).toEqual(["https://x.com/EFHoops", "_blank", "noopener"]);
  });

  it("puts the RSS feed link before the X link in the follow line", async () => {
    const { container } = await loaded();
    openChanges(container);
    expectRssFirst(changes(container).querySelector(".chg-foot .follow")!);
  });

  it("says there were no changes when news.json has none", async () => {
    const { container } = await loaded([]);
    expect(tabs(container)[1]).toHaveTextContent(/^Changes 0$/);
    expect(changes(container)).toHaveTextContent("No status changes in the last 30 days.");
    expect(changes(container).querySelector("li.cr")).toBeNull();
  });
});

describe("/injuries/#changes", () => {
  it("opens with the Changes tab selected", async () => {
    history.replaceState(null, "", "/injuries/#changes");
    const { container } = await loaded();
    expect(tabs(container).map((t) => t.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    expect(changes(container)).toBeVisible();
  });

  it("puts the switch row at #changes in the built page, so the browser lands on it", () => {
    const root = built();
    expect(root.querySelector("#changes")).toHaveClass("inj-tabs");
  });

  it("scrolls the switch into view on a phone once the cards have folded", async () => {
    history.replaceState(null, "", "/injuries/#changes");
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    const { container } = await loaded(ALL, { width: 390 });
    await act(async () => {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    });
    expect(scrolled).toContain(container.querySelector("#changes"));
    expect(tabs(container)[1]).toHaveAttribute("aria-selected", "true");
    expect(container.querySelector('[data-fold-id="inj-intro"] button')).toHaveAttribute("aria-expanded", "false");
  });
});

describe("the live feed", () => {
  const answer = (body: unknown) => fetchFeed.mockResolvedValue({ ok: true, json: async () => body });

  it("redraws the Changes tab and its count from a newer /data/news.json", async () => {
    const fresh = item({ seen_at: "2026-12-06T11:30:00Z", player_code: THIRD, from: "fit", to: "doubtful" });
    answer({ generated_at: "2026-12-06T11:45:00Z", statuses: {}, items: [fresh, ...ALL] });
    const { container } = await loaded();
    openChanges(container);
    expect(fetchFeed).toHaveBeenCalledWith("/data/news.json", { cache: "no-store" });
    expect(tabs(container)[1]).toHaveTextContent(/^Changes 5$/);
    expect(rows(container)[0].dataset.id).toBe(fresh.id);
  });

  it("keeps the built items when the file is not newer or the fetch fails", async () => {
    answer({ generated_at: "2026-12-06T11:00:00Z", statuses: {}, items: [] });
    const same = await loaded();
    openChanges(same.container);
    expect(rows(same.container)).toHaveLength(4);
    same.unmount();
    fetchFeed.mockRejectedValue(new Error("offline"));
    const failed = await loaded();
    openChanges(failed.container);
    expect(rows(failed.container)).toHaveLength(4);
  });
});

describe("the dashboard strip on a phone", () => {
  it("has the follow line to X in its opened list", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T12:00:00Z"));
    const lookups = newsLookups(data, (file) => (file === null ? null : `/${file}`));
    const { container } = render(<NewsStrip feed={{ generated_at: "2026-12-06T11:00:00Z", items: [NEW_OUT] }} builtAt={Date.parse("2026-12-06T12:00:00Z")} lookups={lookups} />);
    await act(async () => {});
    const foot = container.querySelector(".news-foot")!;
    const x = within(foot as HTMLElement).getByRole("link", { name: /Also posted on X @EFHoops/ });
    expect([x.getAttribute("href"), x.getAttribute("target"), x.getAttribute("rel")]).toEqual(["https://x.com/EFHoops", "_blank", "noopener"]);
    expectRssFirst(foot.querySelector(".follow")!);
  });
});
