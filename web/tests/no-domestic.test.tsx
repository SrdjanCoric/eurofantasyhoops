import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import Home from "@/app/(site)/page";
import { checkSiteData, type SiteData } from "@/lib/site-data";
import { builtClub, clubProps } from "./club-helpers";
import { SAMPLE } from "./standings-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const words = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const builtPlayer = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));

/** Real Madrid (MAD) and Baskonia (BAS) play in Liga ACB, the one league domestic.json covers in the sample. */
const busyGap = (d: SiteData) => {
  const mad = d.clubPages.clubs.MAD.roster[0].player_code;
  d.domestic.clubs.MAD.games.push({
    round: 10,
    date: "2026-12-06T18:00:00Z",
    opponent: "Rival",
    home: true,
    club_score: 90,
    opponent_score: 80,
    in_gap: true,
    lines: [{ player_code: mad, minutes: 22, points: 11, rebounds: 7, assists: 3, pir: 15 }],
    unsure: [],
  });
};

describe("no domestic section on any page", () => {
  it("leaves the dashboard without the domestic card, the value row followed straight by the players table", () => {
    const html = renderToStaticMarkup(<Home />);
    const doc = parse(html);
    expect(doc.querySelector('[data-fold-id="dash-domestic"]')).toBeNull();
    expect(doc.querySelector(".dash-domestic")).toBeNull();
    expect(words(doc.body)).not.toMatch(/domestic/i);
    expect(html).toMatch(/data-fold-id="dash-dvp"[\s\S]*?<\/section><\/div><section id="all-players"/);
  });

  it.each([
    ["a covered club", "BAS", undefined],
    ["a covered club that played in its gap", "MAD", busyGap],
  ])("leaves the club page of %s without the domestic card", (_, code, edit) => {
    const doc = builtClub(clubProps(code, edit));
    expect(doc.querySelector('[data-fold-id="cl-domestic"]')).toBeNull();
    expect(words(doc.body)).not.toMatch(/domestic|Liga ACB/i);
  });

  it("leaves the player page of a covered club's player without the domestic card, the opponents card alone in its row", async () => {
    const doc = await builtPlayer("walter-tavares");
    expect(doc.querySelector('[data-fold-id="pl-domestic"]')).toBeNull();
    expect(doc.querySelector('[data-fold-id="pl-opponents"]')).not.toBeNull();
    expect(words(doc.body)).not.toMatch(/domestic|Liga ACB/i);
  });

  it("has no page source that names domestic games, apart from the data reader that still loads the export", () => {
    function sources(dir: string): string[] {
      return readdirSync(dir).flatMap((name) => {
        const file = path.join(dir, name);
        return statSync(file).isDirectory() ? sources(file) : /\.(tsx?|css|json)$/.test(name) ? [file] : [];
      });
    }
    const root = path.resolve(__dirname, "..");
    const said = ["app", "components", "lib"]
      .flatMap((dir) => sources(path.join(root, dir)))
      .filter((file) => !file.endsWith(path.join("lib", "site-data.ts")))
      .filter((file) => /domestic/i.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(root, file));
    expect(said).toEqual([]);
  });
});

describe("the domestic data check", () => {
  /** A copy of the sample data with domestic.json changed by `edit`, or removed when `edit` is null. */
  function copy(edit: ((doc: Record<string, unknown>) => void) | null) {
    const dir = mkdtempSync(path.join(tmpdir(), "domestic-"));
    cpSync(SAMPLE, dir, { recursive: true });
    const file = path.join(dir, "domestic.json");
    if (edit === null) rmSync(file);
    else {
      const doc = JSON.parse(readFileSync(file, "utf8"));
      edit(doc);
      writeFileSync(file, JSON.stringify(doc));
    }
    return dir;
  }

  it("passes the committed sample", () => {
    expect(checkSiteData(SAMPLE)).toEqual([]);
  });

  it("stops the build when domestic.json misses a required field or is missing", () => {
    expect(checkSiteData(copy((doc) => delete doc.players))).toEqual(["domestic.json: at / must have required property 'players'"]);
    expect(checkSiteData(copy(null))).toEqual(["domestic.json: the file is missing"]);
  });
});
