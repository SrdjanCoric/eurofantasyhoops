import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { injuryCardProps } from "@/lib/injury-card";
import { checkSiteData, type SiteData } from "@/lib/site-data";
import { SAMPLE, sampleData } from "./standings-helpers";

const props = (edit?: (data: SiteData) => void) =>
  injuryCardProps(sampleData(edit), (file) => (file === null ? null : `/${file}`));

describe("the injury list the site reads", () => {
  it("is every entry of injuries.json, in the file's order", () => {
    const file = JSON.parse(readFileSync(path.join(SAMPLE, "injuries.json"), "utf8"));
    expect(sampleData().injuries.entries.map((e) => e.player_code)).toEqual(
      file.entries.map((e: { player_code: string }) => e.player_code),
    );
  });

  it("fails the data check when an entry has a status other than the six", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "efh-injuries-"));
    cpSync(SAMPLE, dir, { recursive: true });
    const file = JSON.parse(readFileSync(path.join(dir, "injuries.json"), "utf8"));
    file.entries[0].status = "suspended";
    writeFileSync(path.join(dir, "injuries.json"), JSON.stringify(file));
    expect(checkSiteData(dir)).toEqual([expect.stringMatching(/^injuries\.json: at \/entries\/0\/status /)]);
  });
});

describe("building the injury card", () => {
  it("fails and names the code when an entry's player is not in players.json", () => {
    expect(() => props((d) => (d.injuries.entries[3].player_code = "999999"))).toThrow(/999999/);
  });

  it("fails and names the code when an entry's club is not in clubs.json", () => {
    expect(() => props((d) => (d.injuries.entries[3].club = "QQQ"))).toThrow(/QQQ/);
  });
});
