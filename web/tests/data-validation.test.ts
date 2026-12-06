import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkSiteData, readSiteData, schemaDir } from "@/lib/site-data";

const SAMPLE = path.resolve("sample-data");

function copyOfSample(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "efh-data-"));
  cpSync(SAMPLE, dir, { recursive: true });
  return dir;
}

function copyOfSchemas(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "efh-schemas-"));
  cpSync(schemaDir(), dir, { recursive: true });
  return dir;
}

const editJson = (file: string, edit: (value: any) => void) => {
  const value = JSON.parse(readFileSync(file, "utf8"));
  edit(value);
  writeFileSync(file, JSON.stringify(value));
};

describe("checking the data files against the committed schemas", () => {
  it("uses the schema files committed next to the Python package, not a copy", () => {
    expect(schemaDir()).toBe(path.resolve("..", "schemas", "site-data"));
  });

  it("accepts the committed sample data", () => {
    expect(checkSiteData(SAMPLE)).toEqual([]);
  });

  it("reports a data folder that does not exist, or is a file, in one line", () => {
    const missing = path.join(tmpdir(), "efh-no-such-folder");
    expect(checkSiteData(missing)).toEqual([`${missing}: the data folder does not exist`]);
    const file = path.join(SAMPLE, "meta.json");
    expect(checkSiteData(file)).toEqual([`${file}: the data folder does not exist`]);
  });

  it("names a required file that is missing", () => {
    const dir = copyOfSample();
    rmSync(path.join(dir, "games.json"));
    expect(checkSiteData(dir)).toEqual(["games.json: the file is missing"]);
  });

  it("names a file that is not valid JSON", () => {
    const dir = copyOfSample();
    writeFileSync(path.join(dir, "clubs.json"), "{not json");
    const [problem, ...rest] = checkSiteData(dir);
    expect(rest).toEqual([]);
    expect(problem).toMatch(/^clubs\.json: not valid JSON/);
  });

  it("names the file and the first thing that is wrong when a field is missing", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "meta.json"), (meta) => delete meta.season);
    expect(checkSiteData(dir)).toEqual(["meta.json: at / must have required property 'season'"]);
  });

  it("names the place inside the file and an unlisted field", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "clubs.json"), (data) => (data.clubs[1].colour = "red"));
    expect(checkSiteData(dir)).toEqual([
      "clubs.json: at /clubs/1 must NOT have additional properties ('colour')",
    ]);
  });

  it("checks standings.json and names a wrong number in it", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "standings.json"), (data) => (data.tables.all[0].wins = "11"));
    expect(checkSiteData(dir)).toEqual(["standings.json: at /tables/all/0/wins must be integer,null"]);
    rmSync(path.join(dir, "standings.json"));
    expect(checkSiteData(dir)).toEqual(["standings.json: the file is missing"]);
  });

  it("checks round-cards.json and names a wrong number in it", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "round-cards.json"), (data) => (data.top[0].points = 29.5));
    expect(checkSiteData(dir)).toEqual(["round-cards.json: at /top/0/points must be integer"]);
    rmSync(path.join(dir, "round-cards.json"));
    expect(checkSiteData(dir)).toEqual(["round-cards.json: the file is missing"]);
  });

  it("checks leaders.json and names a missing statistic in it", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "leaders.json"), (data) => delete data.stats.fpt);
    expect(checkSiteData(dir)).toEqual(["leaders.json: at /stats must have required property 'fpt'"]);
    rmSync(path.join(dir, "leaders.json"));
    expect(checkSiteData(dir)).toEqual(["leaders.json: the file is missing"]);
  });

  it("checks value-board.json and names a row field that breaks it", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "value-board.json"), (data) => (data.rows[0].credits = 0));
    expect(checkSiteData(dir)).toEqual(["value-board.json: at /rows/0/credits must be > 0"]);
    rmSync(path.join(dir, "value-board.json"));
    expect(checkSiteData(dir)).toEqual(["value-board.json: the file is missing"]);
  });

  it("checks all-players.json and names a row field that breaks it", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "all-players.json"), (data) => (data.players[0].status = "gtd"));
    expect(checkSiteData(dir)).toEqual(["all-players.json: at /players/0/status must be equal to one of the allowed values"]);
    rmSync(path.join(dir, "all-players.json"));
    expect(checkSiteData(dir)).toEqual(["all-players.json: the file is missing"]);
  });

  it("checks news.json and names an unknown status in it", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "news.json"), (data) => (Object.values(data.statuses)[0] as any).status = "injured");
    const [problem, ...rest] = checkSiteData(dir);
    expect(rest).toEqual([]);
    expect(problem).toMatch(/^news\.json: at \/statuses\/[^/]+\/status must be equal to one of the allowed values$/);
    rmSync(path.join(dir, "news.json"));
    expect(checkSiteData(dir)).toEqual(["news.json: the file is missing"]);
  });

  it("checks member/compare.json with member/compare.schema.json and names it when missing", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "member", "compare.json"), (data) => (data.players[0].percentiles.minutes = 101));
    expect(checkSiteData(dir)).toEqual(["member/compare.json: at /players/0/percentiles/minutes must be <= 100"]);
    rmSync(path.join(dir, "member", "compare.json"));
    expect(checkSiteData(dir)).toEqual(["member/compare.json: the file is missing"]);
  });

  it("rejects a top-level .json file that has no schema of the same name", () => {
    const dir = copyOfSample();
    writeFileSync(path.join(dir, "extra.json"), "{}");
    expect(checkSiteData(dir)).toEqual(["extra.json: no schema extra.schema.json checks this file"]);
  });

  it("leaves other folders and non-JSON files alone", () => {
    const dir = copyOfSample();
    mkdirSync(path.join(dir, "images"));
    writeFileSync(path.join(dir, "images", "x.json"), "{not json");
    writeFileSync(path.join(dir, "notes.txt"), "hello");
    expect(checkSiteData(dir)).toEqual([]);
  });

  it("checks every file in players/ with player.schema.json", () => {
    const schemas = copyOfSchemas();
    writeFileSync(
      path.join(schemas, "player.schema.json"),
      JSON.stringify({
        $schema: "https://json-schema.org/draft/2020-12/schema",
        $id: "player.schema.json",
        type: "object",
        additionalProperties: false,
        required: ["code"],
        properties: { code: { type: "string" } },
      }),
    );
    const dir = copyOfSample();
    rmSync(path.join(dir, "players"), { recursive: true });
    mkdirSync(path.join(dir, "players"));
    writeFileSync(path.join(dir, "players", "a-good.json"), JSON.stringify({ code: "001" }));
    expect(checkSiteData(dir, schemas)).toEqual([]);

    writeFileSync(path.join(dir, "players", "b-bad.json"), JSON.stringify({ code: 1 }));
    expect(checkSiteData(dir, schemas)).toEqual(["players/b-bad.json: at /code must be string"]);
  });

  it("does not treat player.schema.json as a top-level file", () => {
    const schemas = copyOfSchemas();
    writeFileSync(path.join(schemas, "player.schema.json"), JSON.stringify({ $id: "player.schema.json" }));
    expect(checkSiteData(SAMPLE, schemas)).toEqual([]);
  });

  it("rejects files in players/ when there is no player.schema.json", () => {
    const schemas = copyOfSchemas();
    rmSync(path.join(schemas, "player.schema.json"));
    const dir = copyOfSample();
    rmSync(path.join(dir, "players"), { recursive: true });
    mkdirSync(path.join(dir, "players"));
    writeFileSync(path.join(dir, "players", "x.json"), "{}");
    expect(checkSiteData(dir, schemas)).toEqual(["players/x.json: no schema player.schema.json checks this file"]);
  });

  it("checks every file in box-scores/ with box-score.schema.json and does not ask for a box-score.json", () => {
    const dir = copyOfSample();
    expect(checkSiteData(dir)).toEqual([]);
    editJson(path.join(dir, "box-scores", "E2026-149.json"), (doc) => (doc.home.players[0].seconds = "20:36"));
    expect(checkSiteData(dir)).toEqual(["box-scores/E2026-149.json: at /home/players/0/seconds must be integer"]);
  });

  it("rejects files in box-scores/ when there is no box-score.schema.json", () => {
    const schemas = copyOfSchemas();
    rmSync(path.join(schemas, "box-score.schema.json"));
    expect(checkSiteData(SAMPLE, schemas)).toContain("box-scores/E2026-149.json: no schema box-score.schema.json checks this file");
  });

  it("checks every file in member/shots/ with member/shots.schema.json and does not ask for a member/shots.json", () => {
    const dir = copyOfSample();
    mkdirSync(path.join(dir, "member", "shots"), { recursive: true });
    const file = path.join(dir, "member", "shots", "x.json");
    const situations = ["half_court", "fast_break", "second_chance", "off_turnover"].map((situation) => ({ situation, baskets: 0, points: 0 }));
    const zones = JSON.parse(readFileSync(path.join(SAMPLE, "member", "shots", "moses-wright.json"), "utf8")).zones;
    writeFileSync(file, JSON.stringify({ code: "000001", season: "E2026", shots: [{ x: 10, y: 20, made: true, three: false }], unplaced: [], situations, zones }));
    expect(checkSiteData(dir)).toEqual([]);
    editJson(file, (doc) => (doc.shots[0].x = 1.5));
    expect(checkSiteData(dir)).toEqual(["member/shots/x.json: at /shots/0/x must be integer"]);
  });

  it("lists every file that fails, each with its first fault", () => {
    const dir = copyOfSample();
    rmSync(path.join(dir, "clubs.json"));
    editJson(path.join(dir, "meta.json"), (meta) => (meta.season = "2026"));
    expect(checkSiteData(dir)).toEqual([
      "clubs.json: the file is missing",
      'meta.json: at /season must match pattern "^E[0-9]{4}$"',
    ]);
  });

  it("requires photo_file on every player and crest_file on every club", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "players.json"), (data) => delete data.players[2].photo_file);
    editJson(path.join(dir, "clubs.json"), (data) => delete data.clubs[0].crest_file);
    expect(checkSiteData(dir)).toEqual([
      "clubs.json: at /clubs/0 must have required property 'crest_file'",
      "players.json: at /players/2 must have required property 'photo_file'",
    ]);
  });

  it("accepts an image path in its own folder or null, and refuses any other path", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "players.json"), (data) => (data.players[0].photo_file = "images/players/000229.webp"));
    editJson(path.join(dir, "clubs.json"), (data) => (data.clubs[0].crest_file = "images/clubs/asv.jpg"));
    expect(checkSiteData(dir)).toEqual([]);

    for (const bad of ["../images/players/x.png", "images/clubs/000229.png", "images/players/a/b.png", "images/players/x.svg"]) {
      editJson(path.join(dir, "players.json"), (data) => (data.players[0].photo_file = bad));
      expect(checkSiteData(dir), bad).toEqual([
        'players.json: at /players/0/photo_file must match pattern "^images/players/[A-Za-z0-9_-]+\\.(png|jpg|webp)$"',
      ]);
    }
  });

  it("the committed sample data has no images: every photo_file and crest_file is null", () => {
    const read = (name: string) => JSON.parse(readFileSync(path.join(SAMPLE, name), "utf8"));
    expect(read("players.json").players.map((p: any) => p.photo_file)).toEqual(
      read("players.json").players.map(() => null),
    );
    expect(read("clubs.json").clubs.map((c: any) => c.crest_file)).toEqual(read("clubs.json").clubs.map(() => null));
    expect(existsSync(path.join(SAMPLE, "images"))).toBe(false);
  });

  it("refuses to hand out data from a folder that fails the check", () => {
    const dir = copyOfSample();
    rmSync(path.join(dir, "meta.json"));
    expect(() => readSiteData(dir)).toThrow(/meta\.json: the file is missing/);
  });
});

describe("the check that runs at the start of every build", () => {
  const run = (dataDir: string) =>
    spawnSync(process.execPath, ["scripts/check-data.ts"], {
      encoding: "utf8",
      env: { ...process.env, SITE_DATA_DIR: dataDir },
    });

  it("passes on good data", () => {
    const result = run(SAMPLE);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  it("exits non-zero and names the file on bad data", () => {
    const dir = copyOfSample();
    editJson(path.join(dir, "players.json"), (data) => delete data.players[0].slug);
    const result = run(dir);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("players.json: at /players/0 must have required property 'slug'");
  });
});
