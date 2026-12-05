import { render } from "@testing-library/react";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerPhoto from "@/components/PlayerPhoto";
import SeasonStatus from "@/components/SeasonStatus";
import { followPlayers } from "@/lib/account-page";
import { allPlayersProps } from "@/lib/all-players";
import { clubPageProps } from "@/lib/club-page";
import { comparePageProps } from "@/lib/compare";
import { copyImages, imageSrc } from "@/lib/images";
import { injuryCardProps } from "@/lib/injury-card";
import { injuryPageProps } from "@/lib/injury-page";
import { leadersProps } from "@/lib/leaders";
import { compareSource, imageFrom, pricesSource, projectionsSource } from "@/lib/member-context";
import { playerPageProps } from "@/lib/player-page";
import { pricesPageProps } from "@/lib/prices";
import { projectionsPageProps } from "@/lib/projections";
import { roundCardsProps } from "@/lib/round-cards";
import { buildSearchIndex } from "@/lib/search";
import { checkSiteData } from "@/lib/site-data";
import { valueBoardProps } from "@/lib/value-board";
import { readPlayerMemberFiles } from "./member-helpers";
import { SAMPLE, sampleData, type SampleData } from "./standings-helpers";

afterEach(() => vi.unstubAllEnvs());

/** A file in the data folder is served at "/<file>". */
const image = (file: string | null) => (file === null ? null : `/${file}`);

const photoOf = (code: string) => `images/players/${code}.png`;
const thumbOf = (code: string) => `images/players/thumbs/${code}.webp`;

/** Every player has a photo and its thumbnail. */
const withImages = (d: SampleData) => {
  for (const p of d.players) {
    p.photo_file = photoOf(p.code);
    p.thumb_file = thumbOf(p.code);
  }
};

/** Every player-picture address anywhere in `value`. */
function playerPictures(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string" && value.startsWith("/images/players/")) found.push(value);
  else if (Array.isArray(value)) value.forEach((v) => playerPictures(v, found));
  else if (value !== null && typeof value === "object") Object.values(value).forEach((v) => playerPictures(v, found));
  return found;
}

const isThumb = (src: string) => /^\/images\/players\/thumbs\/[^/]+\.webp$/.test(src);

const WRIGHT = "moses-wright";

/** Every place that shows a player picture at 64 px or smaller, built from the data. */
const SMALL: [string, (d: SampleData) => unknown][] = [
  ["value board", (d) => valueBoardProps(d, image)],
  ["season leaders", (d) => leadersProps(d, image)],
  ["round cards", (d) => roundCardsProps(d, image)],
  ["dashboard injury card", (d) => injuryCardProps(d, image)],
  ["injury page", (d) => injuryPageProps(d, image)],
  ["all-players table", (d) => allPlayersProps(d, image)],
  ["club roster", (d) => clubPageProps(d, "OLY", image)],
  ["header search", (d) => buildSearchIndex(d, image)],
  ["account's followed players", (d) => followPlayers(d, image)],
  ["compare page", (d) => comparePageProps(d, d.compare, image)],
  ["price radar", (d) => pricesPageProps(d, d.prices, image)],
  ["projections page", (d) => projectionsPageProps(d, d.projections, image)],
  ["with and without teammates", (d) => playerPageProps(d, WRIGHT, image, SAMPLE, readPlayerMemberFiles(SAMPLE, WRIGHT))!.teammates],
  // The open blocks resolve pictures in the browser through the map the build hands them.
  ["compare page in the browser", (d) => comparePageProps(d, d.compare, imageFrom(compareSource(d, image).images))],
  ["price radar in the browser", (d) => pricesPageProps(d, d.prices, imageFrom(pricesSource(d, image).images))],
  ["projections in the browser", (d) => projectionsPageProps(d, d.projections, imageFrom(projectionsSource(d, image).images))],
];

describe("which picture a player image shows", () => {
  it.each(SMALL)("the %s shows thumbnails only", (_, build) => {
    const pictures = playerPictures(build(sampleData(withImages)));
    expect(pictures.length).toBeGreaterThan(0);
    expect(pictures.filter((src) => !isThumb(src))).toEqual([]);
  });

  it.each(SMALL)("the %s shows the full photo for a player with no thumbnail", (_, build) => {
    const pictures = playerPictures(
      build(
        sampleData((d) => {
          withImages(d);
          for (const p of d.players) p.thumb_file = null;
        }),
      ),
    );
    expect(pictures.length).toBeGreaterThan(0);
    expect(pictures.filter((src) => !/^\/images\/players\/[^/]+\.png$/.test(src))).toEqual([]);
  });

  it.each(SMALL)("the %s shows the initials for a player with no photo", (_, build) => {
    expect(playerPictures(build(sampleData()))).toEqual([]);
  });

  it("the player page's card, the one large picture, shows the full photo", () => {
    const data = sampleData(withImages);
    const props = playerPageProps(data, WRIGHT, image, SAMPLE, readPlayerMemberFiles(SAMPLE, WRIGHT))!;
    const code = data.players.find((p) => p.slug === WRIGHT)!.code;
    expect(props.header.card.photo).toBe(`/${photoOf(code)}`);
  });
});

/** A copy of the sample data where every status-bar leader has a saved photo and thumbnail. */
function dataWithFiles(thumbs: boolean) {
  const dir = mkdtempSync(path.join(tmpdir(), "efh-thumbs-"));
  cpSync(SAMPLE, dir, { recursive: true });
  const file = path.join(dir, "players.json");
  const data = JSON.parse(readFileSync(file, "utf8"));
  mkdirSync(path.join(dir, "images", "players", "thumbs"), { recursive: true });
  for (const p of data.players) {
    p.photo_file = photoOf(p.code);
    p.thumb_file = thumbOf(p.code);
    writeFileSync(path.join(dir, p.photo_file), "photo bytes");
    if (thumbs) writeFileSync(path.join(dir, p.thumb_file), "thumb bytes");
  }
  writeFileSync(file, JSON.stringify(data));
  return dir;
}

describe("pictures on disk", () => {
  it("the status bar's leader chips show thumbnails", () => {
    vi.stubEnv("SITE_DATA_DIR", dataWithFiles(true));
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(<SeasonStatus />), "text/html");
    const srcs = [...doc.querySelectorAll(".ticker img")].map((img) => img.getAttribute("src")!);
    expect(srcs.length).toBeGreaterThan(0);
    expect(srcs.filter((src) => !isThumb(src))).toEqual([]);
  });

  it("a thumbnail the data names but the folder lacks falls back to the full photo", () => {
    vi.stubEnv("SITE_DATA_DIR", dataWithFiles(false));
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(<SeasonStatus />), "text/html");
    const srcs = [...doc.querySelectorAll(".ticker img")].map((img) => img.getAttribute("src")!);
    expect(srcs.length).toBeGreaterThan(0);
    expect(srcs.filter((src) => !/^\/images\/players\/[^/]+\.png$/.test(src))).toEqual([]);
    const data = sampleData(withImages);
    expect(playerPictures(valueBoardProps(data, (f) => imageSrc(f))).filter((src) => isThumb(src))).toEqual([]);
  });

  it("the build copies every named thumbnail into the site", () => {
    const dir = dataWithFiles(true);
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    const copied = copyImages(dir, out);
    const players = JSON.parse(readFileSync(path.join(dir, "players.json"), "utf8")).players as { code: string }[];
    for (const p of players) expect(copied).toContain(thumbOf(p.code));
    expect(readFileSync(path.join(out, thumbOf(players[0].code)), "utf8")).toBe("thumb bytes");
  });
});

describe("the thumb_file field the site reads", () => {
  const edit = (dir: string, value: unknown) => {
    const file = path.join(dir, "players.json");
    const data = JSON.parse(readFileSync(file, "utf8"));
    if (value === undefined) delete data.players[2].thumb_file;
    else data.players[2].thumb_file = value;
    writeFileSync(file, JSON.stringify(data));
  };

  it("is required on every player", () => {
    const dir = dataWithFiles(true);
    edit(dir, undefined);
    expect(checkSiteData(dir)).toEqual(["players.json: at /players/2 must have required property 'thumb_file'"]);
  });

  it("is a WebP file in the thumbnail folder, or null", () => {
    const dir = dataWithFiles(true);
    expect(checkSiteData(dir)).toEqual([]);
    edit(dir, null);
    expect(checkSiteData(dir)).toEqual([]);
    for (const bad of ["images/players/000229.webp", "images/players/thumbs/000229.png", "images/players/thumbs/a/b.webp", "../thumbs/x.webp"]) {
      edit(dir, bad);
      expect(checkSiteData(dir), bad).toEqual([
        'players.json: at /players/2/thumb_file must match pattern "^images/players/thumbs/[A-Za-z0-9_-]+\\.webp$"',
      ]);
    }
  });
});

describe("the small picture element", () => {
  it.each([
    [undefined, 28],
    ["sm", 22],
    ["lg", 40],
    ["sq", 40],
  ] as const)("size %s loads lazily and carries its width and height (%i px)", (size, px) => {
    const img = render(<PlayerPhoto name="Sasha Vezenkov" src="/images/players/thumbs/011196.webp" size={size} />).container
      .firstElementChild as HTMLImageElement;
    expect(img.tagName).toBe("IMG");
    expect(img).toHaveAttribute("src", "/images/players/thumbs/011196.webp");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("width", String(px));
    expect(img).toHaveAttribute("height", String(px));
  });

  it("the initials placeholder stays a placeholder", () => {
    const el = render(<PlayerPhoto name="Sasha Vezenkov" src={null} />).container.firstElementChild as HTMLElement;
    expect(el.tagName).toBe("SPAN");
    expect(el).not.toHaveAttribute("width");
  });

  it("every small picture box in the stylesheet is square, so a square thumbnail shows whole", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    const rules = [...css.matchAll(/([^{}]*\.av[^{}]*)\{([^}]*)\}/g)]
      .filter(([, selector]) => !selector.includes(".pcard.flip"))
      .map(([, selector, body]) => ({
        selector: selector.trim(),
        width: body.match(/(?:^|;)width:([^;]+)/)?.[1],
        height: body.match(/(?:^|;)height:([^;]+)/)?.[1],
      }))
      .filter((r) => r.width !== undefined || r.height !== undefined);
    expect(rules.length).toBeGreaterThan(5);
    for (const r of rules) expect(r, r.selector).toEqual({ ...r, height: r.width });
  });
});
