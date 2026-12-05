import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BLOCK_IDS, canSee, type Level, type Visitor } from "@/lib/access";
import { accessLevelsFile, blockAccess, checkAccessLevels, fileLevel, readAccessLevels } from "@/lib/access-levels";

const SAMPLE = path.resolve("sample-data");
const SETTINGS = path.resolve("..", "access-levels.json");

function copyOfSample(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "efh-access-data-"));
  cpSync(SAMPLE, dir, { recursive: true });
  return dir;
}

/** A copy of access-levels.json with `edit` applied; returns its path. */
function settingsWith(edit: (value: any) => void): string {
  const value = JSON.parse(readFileSync(SETTINGS, "utf8"));
  edit(value);
  const file = path.join(mkdtempSync(path.join(tmpdir(), "efh-access-")), "access-levels.json");
  writeFileSync(file, JSON.stringify(value));
  return file;
}

describe("access-levels.json", () => {
  it("is the file at the top of the repository and lists the eight blocks, all member, with their labels and files", () => {
    expect(accessLevelsFile()).toBe(SETTINGS);
    expect(readAccessLevels().blocks).toEqual({
      compare: { level: "member", label: "the player comparison", files: ["member/compare.json"] },
      projections: { level: "member", label: "projections", files: ["member/projections.json"] },
      "price-radar": { level: "member", label: "the price radar", files: ["member/prices.json"] },
      "round-picks": { level: "member", label: "the picks", files: ["member/round-picks.json"] },
      "shot-map": { level: "member", label: "the shot map", files: ["member/shots/*.json"] },
      "shot-zones": { level: "member", label: "shot choice by zone", files: ["member/shots/*.json"] },
      "with-without": { level: "member", label: "on/off numbers", files: ["member/onoff/*.json"] },
      "game-projection": { level: "member", label: "the game projection", files: ["member/game-projections.json"] },
    });
    expect(BLOCK_IDS).toEqual(Object.keys(readAccessLevels().blocks));
  });

  it("gives each block its level and label", () => {
    expect(blockAccess("with-without")).toEqual({ level: "member", label: "on/off numbers" });
    expect(blockAccess("price-radar", settingsWith((s) => (s.blocks["price-radar"].level = "paid")))).toEqual({ level: "paid", label: "the price radar" });
  });

  it("passes with the committed sample data, which has at least one file for every block", () => {
    expect(checkAccessLevels(SAMPLE)).toEqual([]);
  });

  it("fails and names a file under member/ that no block claims", () => {
    const dir = copyOfSample();
    writeFileSync(path.join(dir, "member", "extra.json"), "{}");
    mkdirSync(path.join(dir, "member", "new"));
    writeFileSync(path.join(dir, "member", "new", "a.json"), "{}");
    expect(checkAccessLevels(dir)).toEqual([
      "member/extra.json: no block of access-levels.json claims this file",
      "member/new/a.json: no block of access-levels.json claims this file",
    ]);
  });

  it("fails and names a block whose file or pattern matches nothing in the export", () => {
    const dir = copyOfSample();
    rmSync(path.join(dir, "member", "onoff"), { recursive: true });
    rmSync(path.join(dir, "member", "compare.json"));
    expect(checkAccessLevels(dir)).toEqual([
      "access-levels.json: block compare: member/compare.json matches no file in the export",
      "access-levels.json: block with-without: member/onoff/*.json matches no file in the export",
    ]);
  });

  it("lets two blocks claim the same file, which then has the higher of their levels", () => {
    const paid = settingsWith((s) => (s.blocks["shot-zones"].level = "paid"));
    expect(checkAccessLevels(SAMPLE, paid)).toEqual([]);
    expect(fileLevel("member/shots/moses-wright.json", paid)).toBe("paid");
    expect(fileLevel("member/shots/moses-wright.json")).toBe("member");
    expect(fileLevel("member/onoff/moses-wright.json", paid)).toBe("member");
    expect(fileLevel("member/shots/sub/moses-wright.json")).toBeNull();
    expect(fileLevel("players/moses-wright.json")).toBeNull();
  });

  it.each([
    ["a level that is not member or paid", (s: any) => (s.blocks.compare.level = "public"), "at /blocks/compare/level must be equal to one of the allowed values"],
    ["a missing field", (s: any) => delete s.blocks.projections.label, "at /blocks/projections must have required property 'label'"],
    ["an unknown field", (s: any) => (s.blocks["shot-map"].note = "x"), "at /blocks/shot-map must NOT have additional properties ('note')"],
    ["an unknown top-level field", (s: any) => (s.extra = 1), "at / must NOT have additional properties ('extra')"],
    ["a file outside member/", (s: any) => (s.blocks.compare.files = ["players/*.json"]), "at /blocks/compare/files/0 must match pattern"],
    ["a block with no files", (s: any) => (s.blocks.compare.files = []), "at /blocks/compare/files must NOT have fewer than 1 items"],
  ])("fails and names the place on %s", (_case, edit, message) => {
    const problems = checkAccessLevels(SAMPLE, settingsWith(edit));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`access-levels.json: ${message}`);
  });

  it("fails when one of the eight blocks is missing: deleting its entry cannot make it public", () => {
    expect(checkAccessLevels(SAMPLE, settingsWith((s) => delete s.blocks["round-picks"]))).toEqual([
      "access-levels.json: block round-picks is missing; a locked block cannot be made public by deleting its entry",
      "member/round-picks.json: no block of access-levels.json claims this file",
    ]);
  });

  it("fails on a block the site does not have", () => {
    const extra = settingsWith((s) => (s.blocks.standings = { level: "member", label: "the standings", files: ["member/compare.json"] }));
    expect(checkAccessLevels(SAMPLE, extra)).toEqual(["access-levels.json: block standings is not a block of the site"]);
  });

  it("refuses to hand out a block's level from a file that fails the check", () => {
    expect(() => blockAccess("compare", settingsWith((s) => (s.blocks.compare.level = "free")))).toThrow(/level must be equal to one of the allowed values/);
  });
});

describe("the level rule", () => {
  const out: Visitor = { signedIn: false };
  const free: Visitor = { signedIn: true, plan: "free" };
  const paid: Visitor = { signedIn: true, plan: "paid" };
  const missing: Visitor = { signedIn: true, plan: null };
  const unknown: Visitor = { signedIn: true, plan: "gold" };
  const levels: Level[] = ["public", "member", "paid"];
  const sees = (v: Visitor) => levels.map((l) => canSee(l, v));

  it("gives the stated answer for every visitor and level", () => {
    expect(sees(out)).toEqual([true, false, false]);
    expect(sees(free)).toEqual([true, true, false]);
    expect(sees(paid)).toEqual([true, true, true]);
    expect(sees(missing)).toEqual([true, false, false]);
    expect(sees(unknown)).toEqual([true, false, false]);
    expect(sees({ signedIn: true, plan: undefined })).toEqual([true, false, false]);
    expect(sees({ signedIn: true, plan: "toString" })).toEqual([true, false, false]);
  });
});

describe("the check that runs at the start of every build", () => {
  /** Runs the build's first step from a copy of the repository's top: its access-levels.json and schemas. */
  const run = (dataDir: string, settings: string = SETTINGS) => {
    const top = mkdtempSync(path.join(tmpdir(), "efh-top-"));
    mkdirSync(path.join(top, "web"));
    cpSync(path.resolve("..", "schemas"), path.join(top, "schemas"), { recursive: true });
    cpSync(settings, path.join(top, "access-levels.json"));
    return spawnSync(process.execPath, [path.resolve("scripts", "check-data.ts")], {
      cwd: path.join(top, "web"),
      encoding: "utf8",
      env: { ...process.env, SITE_DATA_DIR: dataDir },
    });
  };

  it("passes on the committed settings and sample data", () => {
    const result = run(SAMPLE);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  it("exits non-zero and names the block when a copy of access-levels.json leaves one out", () => {
    const result = run(SAMPLE, settingsWith((s) => delete s.blocks.compare));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("access-levels.json: block compare is missing");
  });

  it("exits non-zero and names the file when member/ holds a file no block claims", () => {
    const dir = copyOfSample();
    writeFileSync(path.join(dir, "member", "extra.json"), "{}");
    const result = run(dir);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("member/extra.json: no block of access-levels.json claims this file");
  });
});
