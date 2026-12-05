import { createElement } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AccountView from "@/components/AccountView";
import { followPlayers } from "@/lib/account-page";
import { forgetFollowSync } from "@/lib/follow-sync";
import type { SiteData } from "@/lib/site-data";
import { sampleData } from "./standings-helpers";
import { calls, followRows, json, network, PROJECT, realClient, saveSession, USER_ID, type Req } from "./supabase-helpers";
import { squash } from "./text-page-helpers";

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/supabase")>();
  return { ...real, getSupabase: () => (real.supabaseSettings() === null ? null : (state.client ??= realClient())) };
});
vi.mock("@/lib/login", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/login")>()),
  leavePage: () => {},
}));

const FOLLOWS = "/rest/v1/followed_players";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", PROJECT);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  state.client = null;
  forgetFollowSync();
  window.history.replaceState(null, "", "/account/");
  saveSession();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
});

/**
 * The sample's first five players, renamed and priced by the test: codes C1–C5. `edit` sets
 * anything else.
 */
function data(players: { name: string; credits: number | null; position?: SiteData["players"][number]["position"] }[], edit: (d: SiteData) => void = () => {}) {
  return sampleData((d) => {
    d.allPlayers.players = d.allPlayers.players.slice(0, players.length);
    d.allPlayers.players.forEach((r, i) => {
      const p = d.players.find((x) => x.code === r.code)!;
      r.code = p.code = `C${i + 1}`;
      p.name = players[i].name;
      if (players[i].position !== undefined) p.position = players[i].position;
      r.credits = players[i].credits;
    });
    edit(d);
  });
}

/** The account page for a signed-in visitor whose account follows `follows`; writes succeed unless `write` says otherwise. */
async function page(d: SiteData, follows: string[], write?: () => Response | Error) {
  const requests = network((req: Req) => {
    if (req.url.pathname === "/rest/v1/accounts") return json([{ plan: "free", created_at: "2026-10-02T10:00:00+00:00" }]);
    if (req.url.pathname === FOLLOWS && req.method === "GET") return followRows(follows);
    if (req.url.pathname === FOLLOWS) return write ? write() : new Response(null, { status: 201 });
    return undefined;
  });
  render(createElement(AccountView, { players: followPlayers(d, (file) => (file === null ? null : `/${file}`)) }));
  await screen.findByRole("heading", { name: "Followed players" });
  const followed = () => screen.getByRole("heading", { name: "Followed players" }).closest(".card") as HTMLElement;
  const list = () => followed().querySelector(".list")!;
  const rows = () => [...list().querySelectorAll(".lr")] as HTMLElement[];
  const names = () => rows().map((r) => squash(r.querySelector(".nm")?.textContent));
  const count = () => squash(followed().querySelector(".ch .cnt")?.textContent);
  const star = (name: string) => within(followed()).getByRole("button", { name: `Stop following ${name}` });
  return { requests, followed, list, rows, names, count, star };
}

describe("each followed player's row", () => {
  it("shows a filled star, his photo, his name linking to his page, position, crest and club, and his credits", async () => {
    const d = data([{ name: "Sasha Vezenkov", credits: 20.1, position: "Forward" }]);
    const player = d.players.find((p) => p.code === "C1")!;
    const club = d.clubs.find((c) => c.code === d.allPlayers.players[0].club)!;
    club.crest_file = "images/clubs/oly.png";
    player.photo_file = "images/players/c1.png";
    const view = await page(d, ["C1"]);
    const row = view.rows()[0];
    const parts = [...row.children].map((el) => [el.tagName.toLowerCase(), el.className, squash(el.textContent)]);
    expect(parts).toEqual([
      ["button", "starbtn", "★"],
      ["img", "av", ""],
      ["a", "nm", "Sasha Vezenkov"],
      ["span", "mt", "F"],
      ["img", "crest sm", ""],
      ["span", "mt", club.fantasy_code],
      ["span", "val", "20.1 credits"],
    ]);
    expect(row.querySelector("img.av")).toHaveAttribute("src", "/images/players/c1.png");
    expect(row.querySelector("img.crest")).toHaveAttribute("src", "/images/clubs/oly.png");
    expect(row.querySelector("a.nm")).toHaveAttribute("href", `/player/${player.slug}/`);
    expect(view.star("Sasha Vezenkov")).toHaveAttribute("aria-pressed", "true");
  });

  it("uses the placeholders without a photo or crest, and a dash without a price", async () => {
    const view = await page(
      data([{ name: "Moses Wright", credits: null, position: "Center" }], (s) => {
        for (const c of s.clubs) c.crest_file = null;
        for (const p of s.players) p.photo_file = null;
      }),
      ["C1"],
    );
    const row = view.rows()[0];
    expect(row.querySelector(".av.ph")).toHaveTextContent("MW");
    expect(row.querySelector(".crest.ph")).not.toBeNull();
    expect(squash(row.querySelector(".val")?.textContent)).toBe("–");
    expect(squash(row.querySelectorAll(".mt")[0].textContent)).toBe("C");
  });

  it("shows the credits with one decimal", async () => {
    const view = await page(data([{ name: "Aliou Diarra", credits: 12 }]), ["C1"]);
    expect(squash(view.rows()[0].querySelector(".val")?.textContent)).toBe("12.0 credits");
  });
});

describe("the list's order and count", () => {
  it("orders by credits high to low, players without a price last, ties by name A to Z ignoring case and accents", async () => {
    const view = await page(
      data([
        { name: "Zed Low", credits: 8.5 },
        { name: "émile Same", credits: 15.1 },
        { name: "No Price", credits: null },
        { name: "Top Man", credits: 20.1 },
        { name: "Eli Same", credits: 15.1 },
      ]),
      ["C1", "C2", "C3", "C4", "C5"],
    );
    expect(view.names()).toEqual(["Top Man", "Eli Same", "émile Same", "Zed Low", "No Price"]);
    expect(view.count()).toBe("5");
  });

  it("has no row for a followed code with no player in the data, does not count it, and keeps it on the account", async () => {
    const view = await page(data([{ name: "Top Man", credits: 20.1 }]), ["C1", "GONE1"]);
    expect(view.names()).toEqual(["Top Man"]);
    expect(view.count()).toBe("1");
    expect(calls(view.requests, FOLLOWS).filter((c) => !c.startsWith("GET"))).toEqual([]);
    expect(JSON.parse(window.localStorage.getItem("efh-follow")!)).toEqual(["C1", "GONE1"]);
  });

  it("shows the first sentence of the mock-up's note under the list", async () => {
    const view = await page(data([{ name: "Top Man", credits: 20.1 }]), ["C1"]);
    expect(squash(view.followed().querySelector(".foot")?.textContent)).toBe("Tap the star to stop following a player.");
  });
});

describe("pressing a star on the account page", () => {
  it("un-follows at once: the star empties, the row dims and the number drops, and the row stays", async () => {
    const view = await page(
      data([
        { name: "Top Man", credits: 20.1 },
        { name: "Mid Man", credits: 15.1 },
      ]),
      ["C1", "C2"],
    );
    fireEvent.click(view.star("Top Man"));
    expect(view.star("Top Man")).toHaveAttribute("aria-pressed", "false");
    expect(view.star("Top Man")).toHaveTextContent(/^☆$/);
    expect(view.rows()[0]).toHaveClass("off");
    expect(view.count()).toBe("1");
    expect(view.names()).toEqual(["Top Man", "Mid Man"]);
    expect(JSON.parse(window.localStorage.getItem("efh-follow")!)).toEqual(["C2"]);
    await waitFor(() => expect(calls(view.requests, FOLLOWS).slice(1)).toEqual([`DELETE ?user_id=eq.${USER_ID}&player_code=eq.C1`]));
  });

  it("pressing it again follows him again", async () => {
    const view = await page(data([{ name: "Top Man", credits: 20.1 }]), ["C1"]);
    fireEvent.click(view.star("Top Man"));
    await waitFor(() => expect(calls(view.requests, FOLLOWS)).toHaveLength(2));
    fireEvent.click(view.star("Top Man"));
    expect(view.star("Top Man")).toHaveAttribute("aria-pressed", "true");
    expect(view.star("Top Man")).toHaveTextContent(/^★$/);
    expect(view.rows()[0]).not.toHaveClass("off");
    expect(view.count()).toBe("1");
    await waitFor(() => expect(calls(view.requests, FOLLOWS)[2]).toMatch(/^POST /));
    expect(JSON.parse(window.localStorage.getItem("efh-follow")!)).toEqual(["C1"]);
  });

  it("puts the star back and says 'Could not save. Try again.' when the account refuses", async () => {
    const view = await page(data([{ name: "Top Man", credits: 20.1 }]), ["C1"], () => json({ message: "down" }, 500));
    fireEvent.click(view.star("Top Man"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save. Try again.");
    expect(view.star("Top Man")).toHaveAttribute("aria-pressed", "true");
    expect(view.rows()[0]).not.toHaveClass("off");
    expect(view.count()).toBe("1");
  });
});

describe("nobody followed", () => {
  it("shows the empty line with a link to the player table, and a count of 0", async () => {
    const view = await page(data([{ name: "Top Man", credits: 20.1 }]), []);
    expect(view.rows()).toEqual([]);
    expect(view.count()).toBe("0");
    const empty = view.followed().querySelector(".empty")!;
    expect(squash(empty.textContent)).toBe("You do not follow anyone yet. Click a star next to a player in the player table.");
    expect(within(empty as HTMLElement).getByRole("link", { name: "player table" })).toHaveAttribute("href", "/#all-players");
  });

  it("also when every followed code has left the league", async () => {
    const view = await page(data([{ name: "Top Man", credits: 20.1 }]), ["GONE1"]);
    expect(view.rows()).toEqual([]);
    expect(view.count()).toBe("0");
    expect(view.followed().querySelector(".empty")).not.toBeNull();
  });
});
