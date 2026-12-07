import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SiteHeader from "@/components/SiteHeader";
import type { SearchEntry } from "@/lib/search";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const INDEX: SearchEntry[] = [
  { kind: "player", name: "Moses Wright", sub: "MIL · C", href: "/player/moses-wright/", image: "/images/players/012878.jpg" },
  { kind: "player", name: "Miles Norris", sub: "BAY · F", href: "/player/miles-norris/", image: null },
  { kind: "player", name: "Sasha Vezenkov", sub: "OLY · F", href: "/player/sasha-vezenkov/", image: null },
  { kind: "club", name: "Armani Olimpia Milan", sub: "MIL", href: "/club/mil/", image: null },
  { kind: "club", name: "Olympiacos Piraeus", sub: "OLY", href: "/club/oly/", image: "/images/clubs/oly.png" },
];

type Answer = () => Promise<Response>;
const ok: Answer = async () => new Response(JSON.stringify(INDEX), { headers: { "content-type": "application/json" } });
let fetchMock: ReturnType<typeof vi.fn>;
let opened: string[];

function stubFetch(answer: Answer = ok) {
  fetchMock = vi.fn(answer);
  vi.stubGlobal("fetch", fetchMock);
}

/** Catches the link a click opens, so the test can see it without leaving the page. */
const catchOpen = (event: MouseEvent) => {
  const link = (event.target as Element).closest("a");
  if (link) {
    opened.push(link.getAttribute("href")!);
    event.preventDefault();
  }
};

beforeEach(() => {
  opened = [];
  stubFetch();
  document.addEventListener("click", catchOpen);
});
afterEach(() => {
  document.removeEventListener("click", catchOpen);
  vi.unstubAllGlobals();
});

function setup() {
  const user = userEvent.setup();
  render(<SiteHeader season="E2026" />);
  const box = screen.getByRole("searchbox", { name: "Search players and clubs" });
  const list = document.getElementById(box.getAttribute("aria-controls")!)!;
  return { user, box, list };
}

/** Types into the box and waits until the list shows the result. */
async function search(text: string) {
  const parts = setup();
  await parts.user.click(parts.box);
  await parts.user.type(parts.box, text);
  await waitFor(() => expect(parts.list).toBeVisible());
  return parts;
}

const resultLinks = (list: HTMLElement) => within(list).queryAllByRole("link");

describe("the header search list", () => {
  it("lists matching clubs first when the text starts a club's code or name, then players, as links with image, name and small line", async () => {
    const { list, box } = await search("mil");
    expect(list).toBeVisible();
    expect(box).toHaveAttribute("aria-expanded", "true");
    expect(list.id).toBe("site-sugg");
    expect(box.closest(".search")!.contains(list)).toBe(true);

    const headings = Array.from(list.querySelectorAll(".sg-h")).map((h) => h.textContent);
    // "mil" is Milan's code, so the club comes first and Enter opens it.
    expect(headings).toEqual(["Clubs", "Players"]);
    expect(resultLinks(list).map((a) => [a.lastElementChild!.textContent, a.getAttribute("href")])).toEqual([
      ["Armani Olimpia MilanMIL", "/club/mil/"],
      ["Miles NorrisBAY · F", "/player/miles-norris/"],
      ["Moses WrightMIL · C", "/player/moses-wright/"],
    ]);
    const [milan, norris, wright] = resultLinks(list);
    expect(wright.querySelector("small")).toHaveTextContent(/^MIL · C$/);
    expect(wright.querySelector("img.av")).toHaveAttribute("src", "/images/players/012878.jpg");
    expect(norris.querySelector(".av.ph")).toHaveTextContent(/^MN$/);
    expect(milan.querySelector(".crest.md.ph")).toHaveTextContent(/^MI$/);
    // The clubs heading sits before the first club, the players heading before the first player.
    expect(headings.length).toBe(2);
    const order = Array.from(list.children).map((el) => (el.tagName === "A" ? el.getAttribute("href") : el.textContent));
    expect(order).toEqual(["Clubs", "/club/mil/", "Players", "/player/miles-norris/", "/player/moses-wright/"]);
  });

  it("lists players first when the text only appears inside a club's name", async () => {
    const { list } = await search("n");
    expect(Array.from(list.querySelectorAll(".sg-h")).map((h) => h.textContent)).toEqual(["Players", "Clubs"]);
  });

  it("puts the club first for its code even when its players' small lines match too", async () => {
    const { list } = await search("oly");
    expect(resultLinks(list).map((a) => a.getAttribute("href"))).toEqual(["/club/oly/", "/player/sasha-vezenkov/"]);
  });

  it("shows a crest picture when the club has one and leaves out a group with no match", async () => {
    const { list } = await search("piraeus");
    expect(Array.from(list.querySelectorAll(".sg-h")).map((h) => h.textContent)).toEqual(["Clubs"]);
    const [oly] = resultLinks(list);
    expect(oly).toHaveAttribute("href", "/club/oly/");
    expect(oly.querySelector("img.crest.md")).toHaveAttribute("src", "/images/clubs/oly.png");
  });

  it("says nothing was found, showing the query as plain text", async () => {
    const { list } = await search("<b>zz</b>");
    expect(list).toHaveTextContent("Nothing found for “<b>zz</b>”.");
    expect(list.querySelector("b")).toBeNull();
    expect(resultLinks(list)).toHaveLength(0);
  });

  it("stays closed for an empty box and closes again when the box is emptied", async () => {
    const { user, box, list } = setup();
    await user.click(box);
    await act(async () => {});
    expect(list).not.toBeVisible();
    expect(box).toHaveAttribute("aria-expanded", "false");
    await user.type(box, "mil");
    await waitFor(() => expect(list).toBeVisible());
    await user.clear(box);
    expect(list).not.toBeVisible();
    expect(box).toHaveAttribute("aria-expanded", "false");
    await user.type(box, "   ");
    expect(list).not.toBeVisible();
  });
});

describe("opening and closing the header search", () => {
  it("opens with the matches when the box gets focus with text in it", async () => {
    const { user, box, list } = await search("oly");
    await user.click(document.body);
    expect(list).not.toBeVisible();
    await user.click(box);
    expect(list).toBeVisible();
    expect(box).toHaveAttribute("aria-expanded", "true");
    expect(resultLinks(list).map((a) => a.getAttribute("href"))).toEqual(["/club/oly/", "/player/sasha-vezenkov/"]);
  });

  it("moves down the results with the down arrow and stops at the last", async () => {
    const { user, list } = await search("mil");
    const [first, second, third] = resultLinks(list);
    await user.keyboard("{ArrowDown}");
    expect(first).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(second).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(third).toHaveFocus();
    expect(list).toBeVisible();
  });

  it("moves back up with the up arrow, from the first result to the box", async () => {
    const { user, box, list } = await search("mil");
    const [first, second] = resultLinks(list);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    await user.keyboard("{ArrowUp}");
    expect(first).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(box).toHaveFocus();
    expect(list).toBeVisible();
    expect(second).not.toHaveFocus();
  });

  it("opens the first result on Enter in the box", async () => {
    const { user } = await search("mil");
    await user.keyboard("{Enter}");
    expect(opened).toEqual(["/club/mil/"]);
  });

  it("does nothing on Enter in the box when nothing was found", async () => {
    const { user } = await search("zzz");
    await user.keyboard("{Enter}");
    expect(opened).toEqual([]);
  });

  it("opens a result on Enter on it or a click on it", async () => {
    const { user, list } = await search("mil");
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(opened).toEqual(["/player/miles-norris/"]);
    await user.click(resultLinks(list)[2]);
    expect(opened).toEqual(["/player/miles-norris/", "/player/moses-wright/"]);
  });

  it("keeps the list open while the pointer presses a result, so the click lands", async () => {
    const { user, box, list } = await search("mil");
    await user.pointer({ keys: "[MouseLeft>]", target: resultLinks(list)[0] });
    expect(list).toBeVisible();
    expect(box).toHaveFocus();
    await user.pointer({ keys: "[/MouseLeft]", target: resultLinks(list)[0] });
    expect(opened).toEqual(["/club/mil/"]);
  });

  it("closes on Escape and gives the focus back to the box, from the box or a result", async () => {
    const { user, box, list } = await search("mil");
    await user.keyboard("{Escape}");
    expect(list).not.toBeVisible();
    expect(box).toHaveAttribute("aria-expanded", "false");
    expect(box).toHaveFocus();
    expect(box).toHaveValue("mil");

    await user.type(box, "a");
    await user.keyboard("{Backspace}");
    expect(list).toBeVisible();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    await user.keyboard("{Escape}");
    expect(list).not.toBeVisible();
    expect(box).toHaveFocus();
  });

  it("closes when the focus leaves the box and the list", async () => {
    const { user, list } = await search("mil");
    await user.keyboard("{ArrowDown}");
    await user.tab();
    expect(list).toBeVisible();
    await user.click(document.body);
    expect(list).not.toBeVisible();

    await user.click(screen.getByRole("searchbox"));
    expect(list).toBeVisible();
    await user.tab({ shift: true });
    expect(list).not.toBeVisible();
  });

  it.each([
    ["the request fails", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["the server answers with an error", async () => new Response("missing", { status: 404 })],
    ["the file is not a list", async () => new Response("{}", { headers: { "content-type": "application/json" } })],
  ])("says search is not available when %s", async (_, answer) => {
    stubFetch(answer as Answer);
    const { list } = await search("mil");
    expect(list).toBeVisible();
    expect(list).toHaveTextContent(/^Search is not available right now\.$/);
    expect(resultLinks(list)).toHaveLength(0);
  });
});

describe("loading the search index", () => {
  it("fetches /search-index.json once, on the first focus, and never before", async () => {
    const { user, box, list } = setup();
    await act(async () => {});
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(box);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await user.type(box, "mil");
    await waitFor(() => expect(list).toBeVisible());
    await user.tab();
    await user.click(box);
    await user.clear(box);
    await user.type(box, "oly");
    await waitFor(() => expect(within(list).getByRole("link", { name: /Olympiacos/ })).toBeVisible());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/search-index.json"]);
  });

  it("keeps the list closed while the index loads and opens it when the file arrives", async () => {
    let arrive!: () => void;
    stubFetch(() => new Promise<Response>((resolve) => (arrive = () => resolve(new Response(JSON.stringify(INDEX))))));
    const { user, box, list } = setup();
    await user.click(box);
    await user.type(box, "mil");
    expect(list).not.toBeVisible();
    expect(box).toHaveAttribute("aria-expanded", "false");
    await act(async () => arrive());
    expect(list).toBeVisible();
    expect(resultLinks(list)).toHaveLength(3);
  });
});

describe("a search address (/?q=…), the target of the site's search action for search engines", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("opens the search with the address's text in the box and its matches listed", async () => {
    window.history.replaceState(null, "", "/?q=moses");
    const { box, list } = setup();
    expect(box).toHaveValue("moses");
    expect(box).toHaveFocus();
    await waitFor(() => expect(list).toBeVisible());
    expect(resultLinks(list).map((a) => a.getAttribute("href"))).toEqual(["/player/moses-wright/"]);
  });

  it("leaves the search closed and the index unfetched with no text in the address", async () => {
    window.history.replaceState(null, "", "/?q=%20");
    const { box } = setup();
    await act(async () => {});
    expect(box).toHaveValue("");
    expect(box).not.toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
