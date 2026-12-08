import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyImages, imageSrc, imagesEnabled } from "@/lib/images";

const SAMPLE = path.resolve("sample-data");
const SCRIPTS = path.resolve("scripts");

afterEach(() => vi.unstubAllEnvs());

const editJson = (file: string, edit: (value: any) => void) => {
  const value = JSON.parse(readFileSync(file, "utf8"));
  edit(value);
  writeFileSync(file, JSON.stringify(value));
};

/** A copy of the sample data where the first player and the first club name a saved image. */
function dataWithImages() {
  const dir = mkdtempSync(path.join(tmpdir(), "efh-data-"));
  cpSync(SAMPLE, dir, { recursive: true });
  const players = JSON.parse(readFileSync(path.join(dir, "players.json"), "utf8")).players;
  const clubs = JSON.parse(readFileSync(path.join(dir, "clubs.json"), "utf8")).clubs;
  const photo = `images/players/${players[0].code}.jpg`;
  const crest = `images/clubs/${clubs[0].code.toLowerCase()}.png`;
  editJson(path.join(dir, "players.json"), (data) => (data.players[0].photo_file = photo));
  editJson(path.join(dir, "clubs.json"), (data) => (data.clubs[0].crest_file = crest));
  mkdirSync(path.join(dir, "images", "players"), { recursive: true });
  mkdirSync(path.join(dir, "images", "clubs"), { recursive: true });
  writeFileSync(path.join(dir, photo), "photo bytes");
  writeFileSync(path.join(dir, crest), "crest bytes");
  // Left over from an earlier run: named by no field.
  writeFileSync(path.join(dir, "images", "clubs", `${clubs[0].code.toLowerCase()}.webp`), "old crest");
  writeFileSync(path.join(dir, "images", "players", "999999.png"), "old photo");
  return { dir, photo, crest, players, clubs };
}

/** Adds to `dir` a news.json item whose picture is saved, and a left-over picture named by no item. */
function withNewsPicture(dir: string, player: { code: string; name: string; club: string }) {
  const id = `20261206T070000Z-${player.code}`;
  const picture = `images/news/${id}.png`;
  editJson(path.join(dir, "news.json"), (data) => {
    data.items = [
      {
        id,
        seen_at: "2026-12-06T07:00:00Z",
        player_code: player.code,
        player_name: player.name,
        club: player.club,
        from: "fit",
        to: "out",
        kind: "new",
        big: true,
        round: 17,
        reason: "injury",
        injury_type: "Knee",
        note: "Knee injury. Out of round 17.",
        note_parts: null,
        source: { name: "BasketNews", url: "https://basketnews.com/news-1.html" },
        image: picture,
        post_text: `🚨 ${player.name} is Out for round 17 — knee. Source: BasketNews`,
        page_url: null,
      },
    ];
  });
  mkdirSync(path.join(dir, "images", "news"), { recursive: true });
  writeFileSync(path.join(dir, picture), "news picture bytes");
  writeFileSync(path.join(dir, "images", "news", "20261101T070000Z-000001.png"), "old picture");
  return picture;
}

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"))
    .sort();
}

describe("the EFH_IMAGES setting", () => {
  it.each([
    [undefined, true],
    ["on", true],
    ["off", false],
  ])("%s means images are %s", (value, on) => {
    vi.stubEnv("EFH_IMAGES", value);
    expect(imagesEnabled()).toBe(on);
  });

  it.each(["maybe", "OFF", "", "1"])("stops on %j, naming the variable and the two allowed values", (value) => {
    vi.stubEnv("EFH_IMAGES", value);
    expect(() => imagesEnabled()).toThrow(/EFH_IMAGES.*'on'.*'off'/);
  });
});

describe("the address a page shows for an image", () => {
  it("is the file's path from the site root when the file is in the data folder", () => {
    const { dir, photo, crest } = dataWithImages();
    expect(imageSrc(photo, dir)).toBe(`/${photo}`);
    expect(imageSrc(crest, dir)).toBe(`/${crest}`);
  });

  it("is null for no file, and for a named file that is not in the data folder", () => {
    const { dir } = dataWithImages();
    expect(imageSrc(null, dir)).toBeNull();
    expect(imageSrc("images/players/123456.png", dir)).toBeNull();
  });

  it("is null for every file when images are off", () => {
    const { dir, photo, crest } = dataWithImages();
    vi.stubEnv("EFH_IMAGES", "off");
    expect(imageSrc(photo, dir)).toBeNull();
    expect(imageSrc(crest, dir)).toBeNull();
  });

  it("reads the folder SITE_DATA_DIR names when no folder is given", () => {
    const { dir, photo } = dataWithImages();
    vi.stubEnv("SITE_DATA_DIR", dir);
    expect(imageSrc(photo)).toBe(`/${photo}`);
  });
});

describe("copying images into the site output", () => {
  it("copies exactly the files the data names, never a left-over file", () => {
    const { dir, photo, crest } = dataWithImages();
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    expect(copyImages(dir, out)).toEqual([crest, photo].sort());
    expect(filesUnder(out)).toEqual([crest, photo].sort());
    expect(readFileSync(path.join(out, photo), "utf8")).toBe("photo bytes");
    expect(readFileSync(path.join(out, crest), "utf8")).toBe("crest bytes");
  });

  it("copies the picture of each news item news.json names, at the same path", () => {
    const { dir, photo, crest, players } = dataWithImages();
    const picture = withNewsPicture(dir, players[0]);
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    expect(copyImages(dir, out)).toEqual([crest, picture, photo].sort());
    expect(filesUnder(out)).toEqual([crest, picture, photo].sort());
    expect(readFileSync(path.join(out, picture), "utf8")).toBe("news picture bytes");
  });

  it("copies no news picture when images are off", () => {
    const { dir, players } = dataWithImages();
    withNewsPicture(dir, players[0]);
    vi.stubEnv("EFH_IMAGES", "off");
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    expect(copyImages(dir, out)).toEqual([]);
    expect(existsSync(path.join(out, "images"))).toBe(false);
  });

  it("skips a named file that is not in the data folder without failing", () => {
    const { dir, crest } = dataWithImages();
    editJson(path.join(dir, "players.json"), (data) => (data.players[1].photo_file = "images/players/123456.png"));
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    expect(copyImages(dir, out).sort()).toContain(crest);
    expect(filesUnder(out)).not.toContain("images/players/123456.png");
  });

  it("copies nothing and makes no images folder when images are off", () => {
    const { dir } = dataWithImages();
    vi.stubEnv("EFH_IMAGES", "off");
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    expect(copyImages(dir, out)).toEqual([]);
    expect(existsSync(path.join(out, "images"))).toBe(false);
  });

  it("copies nothing and makes no images folder for the committed sample data", () => {
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    expect(copyImages(SAMPLE, out)).toEqual([]);
    expect(existsSync(path.join(out, "images"))).toBe(false);
  });

  it("refuses a data folder that fails its check", () => {
    const { dir } = dataWithImages();
    editJson(path.join(dir, "players.json"), (data) => (data.players[0].photo_file = "../../secret.png"));
    expect(() => copyImages(dir, mkdtempSync(path.join(tmpdir(), "efh-out-")))).toThrow(/players\.json/);
  });
});

describe("the build steps", () => {
  const run = (script: string, env: Record<string, string | undefined>, ...args: string[]) =>
    spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], {
      encoding: "utf8",
      env: { ...process.env, EFH_IMAGES: undefined, SITE_DATA_DIR: undefined, ...env } as NodeJS.ProcessEnv,
    });

  it("the data check stops on an unknown EFH_IMAGES before anything is built", () => {
    const result = run("check-data.ts", { EFH_IMAGES: "maybe", SITE_DATA_DIR: SAMPLE });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("EFH_IMAGES");
  });

  it("the data check passes with EFH_IMAGES on or off", () => {
    for (const value of ["on", "off"]) {
      const result = run("check-data.ts", { EFH_IMAGES: value, SITE_DATA_DIR: SAMPLE });
      expect(result.stderr).toBe("");
      expect(result.status).toBe(0);
    }
  });

  it("the copy step puts the named images into the output folder it is given", () => {
    const { dir, photo, crest } = dataWithImages();
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    const result = run("copy-images.ts", { SITE_DATA_DIR: dir }, out);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(filesUnder(out)).toEqual([crest, photo].sort());
  });

  it("the copy step copies nothing when images are off", () => {
    const { dir } = dataWithImages();
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    const result = run("copy-images.ts", { SITE_DATA_DIR: dir, EFH_IMAGES: "off" }, out);
    expect(result.status).toBe(0);
    expect(filesUnder(out)).toEqual([]);
  });

  it("the copy step stops on an unknown EFH_IMAGES", () => {
    const { dir } = dataWithImages();
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    const result = run("copy-images.ts", { SITE_DATA_DIR: dir, EFH_IMAGES: "maybe" }, out);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("EFH_IMAGES");
  });

  it("runs after the Next.js build in pnpm build", () => {
    const scripts = JSON.parse(readFileSync(path.resolve("package.json"), "utf8")).scripts;
    expect(scripts.build).toBe(
      "node scripts/check-data.ts && node scripts/pack-locked-data.ts && next build && node scripts/build-languages.ts && node scripts/copy-images.ts && node scripts/publish-news.ts && node scripts/publish-latest-video.ts && node scripts/publish-injuries.ts && node scripts/publish-status.ts && node scripts/drop-unscheduled-round.ts && node scripts/page-fingerprints.ts && node scripts/check-html.ts",
    );
  });
});
