import { render, screen, within } from "@testing-library/react";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute, { dynamicParams, generateMetadata, generateStaticParams } from "@/app/(site)/player/[slug]/page";
import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPage from "@/components/PlayerPage";
import SiteHeader from "@/components/SiteHeader";
import { playerPageProps } from "@/lib/player-page";
import { checkSiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { SAMPLE, sampleData } from "./standings-helpers";

const nav = vi.hoisted(() => ({ pathname: "/player/moses-wright/" }));
vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => nav.pathname,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const route = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));
const image = (file: string | null) => (file === null ? null : `/${file}`);

describe("the player route", () => {
  it("builds one page per player in players.json, and no other", async () => {
    expect(dynamicParams).toBe(false);
    const slugs = sampleData().players.map((p) => ({ slug: p.slug }));
    expect(slugs.length).toBeGreaterThan(300);
    expect(await generateStaticParams()).toEqual(slugs);
  });

  it("titles the page with the display name", async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ slug: "moses-wright" }) });
    expect(meta.title).toBe("Moses Wright fantasy stats, price and form | Euro Fantasy Hoops");
  });

  it("starts with the back link to all players, then the header band with the name as main heading", async () => {
    const doc = await route("moses-wright");
    const main = doc.querySelector("main")!;
    const back = main.firstElementChild as HTMLAnchorElement;
    expect(back.textContent).toBe("← Back to all players");
    expect(back.getAttribute("href")).toBe("/#all-players");
    expect(back.nextElementSibling!.getAttribute("aria-label")).toBe("Player summary");
    expect(main.querySelector("h1")!.textContent).toBe("Moses Wright");
    expect(main.querySelector('button[aria-pressed="false"]')!.getAttribute("aria-label")).toMatch(/^Player card for /);
  });

  it("opts the page in to Expand all / Collapse all", async () => {
    expect((await route("moses-wright")).querySelector("main")!.hasAttribute("data-fold-all")).toBe(true);
  });

  it("marks the Players pill, and only it, as current on a player page", () => {
    nav.pathname = "/player/moses-wright/";
    render(<SiteHeader season="E2026" />);
    const current = screen.getAllByRole("link", { current: "page" });
    expect(current.map((a) => a.textContent)).toEqual(["Players"]);
  });
});

describe("Expand all / Collapse all on the player page", () => {
  /** The page with a stand-in collapsible card, as the later card tasks will add. */
  function renderWithCard(width: number) {
    fakeMedia({ width });
    const props = playerPageProps(sampleData(), "moses-wright", image, SAMPLE)!;
    const card = (
      <CollapsibleSection id="pl-fpts" starts="open" className="card" title="Fantasy points">
        <p>17.3 a game</p>
      </CollapsibleSection>
    );
    return render(<PlayerPage {...props} cards={[{ slot: "pl-fpts", card }]} />);
  }

  it("shows the button beside the back link on a phone", () => {
    const { container } = renderWithCard(390);
    const main = container.querySelector("main")!;
    const button = within(main).getByRole("button", { name: /Expand all|Collapse all/ });
    expect(button.closest(".foldall")).toHaveClass("beside");
    expect(main.firstElementChild).toHaveClass("backlink");
    expect(main.children[1]).toBe(button.closest(".foldall"));
  });

  it("shows no button above 720px", () => {
    const { container } = renderWithCard(721);
    expect(within(container).queryByRole("button", { name: /Expand all|Collapse all/ })).toBeNull();
  });
});

describe("the per-player files", () => {
  it("are all checked against player.schema.json, and a file that does not match is named", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "efh-player-"));
    try {
      cpSync(SAMPLE, dir, { recursive: true });
      expect(checkSiteData(dir)).toEqual([]);
      const file = path.join(dir, "players", "moses-wright.json");
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), profile: { games: 15 } }));
      expect(checkSiteData(dir)).toEqual(["players/moses-wright.json: at /profile must have required property 'first_names'"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
