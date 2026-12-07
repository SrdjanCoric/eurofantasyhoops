import { describe, expect, it } from "vitest";
import { dynamic, GET } from "@/app/llms.txt/route";
import { llmsTxt } from "@/lib/llms";
import { sampleData } from "./standings-helpers";

const SITE = "https://eurofantasyhoops.com";

describe("/llms.txt", () => {
  it("is a static plain-text file built from the site data", async () => {
    expect(dynamic).toBe("force-static");
    const response = GET();
    expect(response.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(await response.text()).toBe(llmsTxt(sampleData()));
  });

  it("says what the site is, for which season, and when its data was last updated", () => {
    const text = llmsTxt(sampleData());
    const lines = text.split("\n");
    expect(lines[0]).toBe("# Euro Fantasy Hoops");
    expect(lines[2]).toMatch(/^> .*EuroLeague fantasy.*2026-27 season/);
    expect(text).toContain("Data last updated: 5 December 2026, 08:00 UTC.");
    expect(text).toContain("Updated after every game.");
  });

  it("links every main page with the question it answers", () => {
    const text = llmsTxt(sampleData());
    const link = (path: string) => new RegExp(`^- \\[[^\\]]+\\]\\(${SITE}${path.replace(/\//g, "\\/")}\\): \\S.+$`, "m");
    for (const path of ["/", "/injuries/", "/prices/", "/round/16/", "/compare/", "/about/"]) expect(text).toMatch(link(path));
    expect(text).toMatch(/\]\(https:\/\/eurofantasyhoops\.com\/\): .*standings.*value board/);
    expect(text).toMatch(/\]\(https:\/\/eurofantasyhoops\.com\/injuries\/\): .*out.*doubtful/i);
    expect(text).toMatch(/\]\(https:\/\/eurofantasyhoops\.com\/prices\/\): .*break-even/);
    expect(text).toContain(`[Round 16 preview](${SITE}/round/16/)`);
  });

  it("names the round preview's own address while no round is scheduled", () => {
    const text = llmsTxt(sampleData((d) => (d.roundPreview.round = null)));
    expect(text).toContain(`[Round preview](${SITE}/round-preview/)`);
    expect(text).not.toContain("/round/16/");
  });

  it("gives the address pattern of player, club, match and round pages, with a real example of each", () => {
    const data = sampleData();
    const text = llmsTxt(data);
    const player = data.players[0];
    const club = data.clubs[0];
    expect(text).toContain(`${SITE}/player/<slug>/`);
    expect(text).toContain(`[${player.name}](${SITE}/player/${player.slug}/)`);
    expect(text).toContain(`${SITE}/club/<code>/`);
    expect(text).toContain(`${SITE}/match/<id>/`);
    expect(text).toContain(`${SITE}/round/<n>/`);
    expect(text).toContain(`[${club.name}](${SITE}/club/${club.code.toLowerCase()}/)`);
  });

  it("lists every club's page", () => {
    const data = sampleData();
    const text = llmsTxt(data);
    for (const club of data.clubs) expect(text).toContain(`- [${club.name}](${SITE}/club/${club.code.toLowerCase()}/)`);
  });

  it("says where the numbers come from", () => {
    const text = llmsTxt(sampleData());
    expect(text).toContain("the EuroLeague's public data feed");
    expect(text).toContain("the EuroLeague Fantasy Challenge");
    expect(text).toContain("the sources each injury entry links to");
  });
});
