import { render, screen, within } from "@testing-library/react";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import Home from "@/app/(site)/page";
import LatestVideo, { LatestVideoCard } from "@/components/LatestVideo";
import { copyImages } from "@/lib/images";
import { LATEST_VIDEO_PATH, publishLatestVideo, videoLength } from "@/lib/latest-video";
import { NEVER_TRANSLATED } from "@/lib/never-translate";
import { checkSiteData, readSiteData, type LatestVideo as Video } from "@/lib/site-data";
import { EL } from "@/lib/text-el";
import { EN } from "@/lib/text-en";
import { ES } from "@/lib/text-es";
import { SR } from "@/lib/text-sr";
import { AS_WRITTEN } from "@/lib/text";
import { parse } from "./text-page-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));

const SAMPLE = path.resolve("sample-data");
const SCRIPTS = path.resolve("scripts");
const CSS = readFileSync(path.resolve("app", "site.css"), "utf8");
const TITLE = "Sell Diarra Before Round 16? | EuroLeague Fantasy";
const VIDEO: Video = {
  id: "FDnkOXoCjvc",
  title: TITLE,
  published_at: "2026-12-08T10:14:58Z",
  length_seconds: 62,
  url: "https://www.youtube.com/watch?v=FDnkOXoCjvc",
  cover: "images/latest-video/FDnkOXoCjvc.jpg",
};
const COVER = "/images/latest-video/FDnkOXoCjvc.jpg";

afterEach(() => vi.unstubAllEnvs());

/** A copy of the sample data whose latest-video.json names `video`, with its cover saved when `cover`. */
function dataWith(video: Video | null, cover = true): string {
  const dir = mkdtempSync(path.join(tmpdir(), "efh-video-"));
  cpSync(SAMPLE, dir, { recursive: true });
  writeFileSync(path.join(dir, "latest-video.json"), JSON.stringify({ video }));
  if (video && cover) {
    mkdirSync(path.join(dir, "images", "latest-video"), { recursive: true });
    writeFileSync(path.join(dir, video.cover), "jpeg bytes");
  }
  return dir;
}

/** The rule bodies for exactly this selector, in order, wherever they sit. */
function rules(selector: string, css = CSS): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...css.matchAll(new RegExp(`(?:^|[}\\s])${escaped}\\{([^}]*)\\}`, "g"))].map((m) => m[1]);
}

/** The body of the phones media block that holds `marker`. */
function phoneBlock(marker: string): string {
  const blocks = [...CSS.matchAll(/@media \(max-width:720px\)\{([^@]*?)\n\}/g)].map((m) => m[1]);
  return blocks.find((b) => b.includes(marker)) ?? "";
}

describe("the video length", () => {
  it.each([
    [62, "1:02"],
    [5, "0:05"],
    [600, "10:00"],
    [3599, "59:59"],
    [3600, "1:00:00"],
    [3723, "1:02:03"],
    [36000, "10:00:00"],
  ])("writes %i seconds as %s", (seconds, text) => {
    expect(videoLength(seconds)).toBe(text);
  });
});

describe("the Latest video card", () => {
  it("is one link to the watch page in a new tab, named for the video", () => {
    const { container } = render(<LatestVideoCard video={VIDEO} cover={COVER} />);
    const links = container.querySelectorAll("a");
    expect(links).toHaveLength(1);
    const card = screen.getByRole("link", { name: `Latest video on YouTube: ${TITLE}` });
    expect(card).toBe(links[0]);
    expect(card).toHaveAttribute("href", VIDEO.url);
    expect(card).toHaveAttribute("target", "_blank");
    expect(card).toHaveAttribute("rel", "noopener");
    expect(card).toHaveClass("card", "vidcard");
  });

  it("shows the heading, the cover from the site, the title as written, the length and Watch", () => {
    const { container } = render(<LatestVideoCard video={VIDEO} cover={COVER} />);
    const card = container.firstElementChild as HTMLElement;
    expect(within(card).getByRole("heading", { level: 2 })).toHaveTextContent(/^Latest video$/);
    const img = card.querySelector(".vid-cover img")!;
    expect(img).toHaveAttribute("src", COVER);
    expect(img).toHaveAttribute("alt", "");
    expect(card.querySelector(".vid-cover .vid-play svg[aria-hidden='true']")).not.toBeNull();
    expect(card.querySelector(".vid-cover .vid-len")).toHaveTextContent(/^1:02$/);
    const title = card.querySelector(".vid-title")!;
    expect(title.textContent).toBe(TITLE);
    expect(title).toHaveAttribute(AS_WRITTEN);
    expect(card.querySelector(".vid-meta")).toHaveTextContent(/^1:02 · YouTube$/);
    expect([...card.querySelectorAll(".vid-watch")].map((w) => w.textContent)).toEqual(["Watch →", "Watch →"]);
    expect(card.querySelector(".ch .vid-watch")).not.toBeNull();
    expect(card.querySelector(".vid-foot .vid-watch")).not.toBeNull();
    expect(container.querySelector("iframe, script, video, object, embed")).toBeNull();
  });

  it("writes a long video's length with hours", () => {
    const { container } = render(<LatestVideoCard video={{ ...VIDEO, length_seconds: 3723 }} cover={COVER} />);
    expect(container.querySelector(".vid-len")).toHaveTextContent(/^1:02:03$/);
    expect(container.querySelector(".vid-meta")).toHaveTextContent(/^1:02:03 · YouTube$/);
  });

  it("on desktop: a full-width 16:9 cover filled and centred, the title under it, Watch at the foot", () => {
    expect(rules(".vidcard .vid-body")[0]).toContain("flex-direction:column");
    const cover = rules(".vidcard .vid-cover")[0];
    expect(cover).toContain("aspect-ratio:16/9");
    expect(cover).toContain("width:100%");
    const img = rules(".vidcard .vid-cover img")[0];
    expect(img).toContain("object-fit:cover");
    expect(img).toContain("object-position:center");
    expect(rules(".vidcard .ch .vid-watch")[0]).toContain("display:none");
  });

  it("on phones: a compact row, small cover on the left, Watch in the top right, no length chip", () => {
    const phone = phoneBlock(".vidcard");
    expect(phone).toMatch(/\.vidcard \.vid-body\{[^}]*flex-direction:row/);
    expect(phone).toMatch(/\.vidcard \.vid-cover\{[^}]*width:112px/);
    expect(phone).toMatch(/\.vidcard \.ch \.vid-watch\{[^}]*display:inline-flex/);
    expect(phone).toMatch(/\.vidcard \.vid-foot \.vid-watch\{[^}]*display:none/);
    expect(phone).toMatch(/\.vidcard \.vid-len\{[^}]*display:none/);
  });

  it("on phones sits right after Player of the round and before Round preview", () => {
    const phone = phoneBlock(".topgrid>.stack>.vidcard");
    expect(phone).toContain(".topgrid>.stack>.vidcard{order:-3}");
    // Same order as the hero, after it in the page; Round preview (-2) and the injury report (-1) follow.
    expect(CSS).toContain(".topgrid>.stack>.hero{order:-3}");
    expect(CSS).toContain(".topgrid>.pvcard{order:-2}");
  });
});

describe("the dashboard's Latest video", () => {
  it("is under Player of the round, before Highest PIR this season, in the same column", async () => {
    vi.stubEnv("SITE_DATA_DIR", dataWith(VIDEO));
    const doc = parse(renderToStaticMarkup(await Home()));
    const stack = doc.querySelector(".topgrid > .stack.s3")!;
    expect([...stack.children].map((c) => c.classList[0] === "card" ? c.classList[1] : c.classList[0]).slice(0, 3)).toEqual([
      "hero",
      "vidcard",
      "season-best",
    ]);
    const card = stack.querySelector("a.vidcard")!;
    expect(card.getAttribute("href")).toBe(VIDEO.url);
    expect(card.querySelector("img")?.getAttribute("src")).toBe(COVER);
  });

  it("loads nothing from a YouTube or Google host: no frame, no script, no picture from there", async () => {
    vi.stubEnv("SITE_DATA_DIR", dataWith(VIDEO));
    const html = renderToStaticMarkup(await Home());
    const doc = parse(html);
    expect(doc.querySelector("iframe")).toBeNull();
    const loaded = [...doc.querySelectorAll("[src], link[href]")].map((el) => el.getAttribute("src") ?? el.getAttribute("href") ?? "");
    expect(loaded.filter((address) => /youtube|ytimg|google/i.test(address))).toEqual([]);
    expect(html).not.toMatch(/ytimg|youtube-nocookie|googleapis/);
  });

  it.each([
    ["there is no video", () => dataWith(null)],
    ["the cover file is missing", () => dataWith(VIDEO, false)],
  ])("is not shown when %s", (_, data) => {
    vi.stubEnv("SITE_DATA_DIR", data());
    const { container } = render(<LatestVideo />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is not shown with images off", () => {
    vi.stubEnv("SITE_DATA_DIR", dataWith(VIDEO));
    vi.stubEnv("EFH_IMAGES", "off");
    const { container } = render(<LatestVideo />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is shown from a data folder holding the video and its cover", () => {
    vi.stubEnv("SITE_DATA_DIR", dataWith(VIDEO));
    render(<LatestVideo />);
    expect(screen.getByRole("link", { name: `Latest video on YouTube: ${TITLE}` })).toHaveAttribute("href", VIDEO.url);
  });
});

describe("latest-video.json in the site", () => {
  it("is a required data file with its own schema, and the sample data passes it", () => {
    expect(checkSiteData(SAMPLE)).toEqual([]);
    expect(readSiteData(SAMPLE).latestVideo).toEqual({ video: expect.anything() });
    const dir = dataWith(VIDEO);
    writeFileSync(path.join(dir, "latest-video.json"), JSON.stringify({ video: { ...VIDEO, cover: "../x.jpg" } }));
    expect(checkSiteData(dir).join("\n")).toMatch(/^latest-video\.json: /m);
  });

  it("is published at data/latest-video.json byte for byte, where the next build reads it", () => {
    expect(LATEST_VIDEO_PATH).toBe("data/latest-video.json");
    const dir = dataWith(VIDEO);
    const marked = readFileSync(path.join(dir, "latest-video.json"), "utf8") + " ";
    writeFileSync(path.join(dir, "latest-video.json"), marked);
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    publishLatestVideo(dir, out);
    expect(readFileSync(path.join(out, "data", "latest-video.json"), "utf8")).toBe(marked);
  });

  it("is a build step after the pages are built, run by its own script", () => {
    const steps: string[] = JSON.parse(readFileSync("package.json", "utf8")).scripts.build.split(" && ");
    expect(steps).toContain("node scripts/publish-latest-video.ts");
    expect(steps.indexOf("node scripts/publish-latest-video.ts")).toBeGreaterThan(steps.indexOf("next build"));
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    const result = spawnSync(process.execPath, [path.join(SCRIPTS, "publish-latest-video.ts"), out], {
      encoding: "utf8",
      env: { ...process.env, SITE_DATA_DIR: SAMPLE } as NodeJS.ProcessEnv,
    });
    expect(result.status).toBe(0);
    expect(readFileSync(path.join(out, "data", "latest-video.json"), "utf8")).toBe(
      readFileSync(path.join(SAMPLE, "latest-video.json"), "utf8"),
    );
  });

  it("copies the video's cover to /images/latest-video/ with the other named images", () => {
    const dir = dataWith(VIDEO);
    const out = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    expect(copyImages(dir, out)).toContain(VIDEO.cover);
    expect(readFileSync(path.join(out, VIDEO.cover), "utf8")).toBe("jpeg bytes");
    const none = mkdtempSync(path.join(tmpdir(), "efh-out-"));
    copyImages(dataWith(null), none);
    expect(existsSync(path.join(none, "images", "latest-video"))).toBe(false);
  });
});

describe("the card's words in every language", () => {
  const KEYS = ["video.latest", "video.watch", "video.label", "video.meta", "footer.youtube"] as const;

  it("are in the English list as the card and footer show them", () => {
    expect(KEYS.map((key) => EN[key])).toEqual([
      "Latest video",
      "Watch →",
      "Latest video on YouTube: {title}",
      "{length} · YouTube",
      "Watch {handle} on YouTube",
    ]);
  });

  it.each([
    ["es", ES],
    ["sr", SR],
    ["el", EL],
  ] as const)("are translated in %s, keeping the YouTube brand name", (_, list) => {
    for (const key of ["video.latest", "video.watch", "video.label", "footer.youtube"] as const) {
      expect(list[key], key).not.toBe(EN[key]);
    }
    for (const key of ["video.label", "video.meta", "footer.youtube"] as const) expect(list[key], key).toContain("YouTube");
    expect(list["video.watch"]).toMatch(/ →$/);
  });

  it("keep YouTube among the terms never translated", () => {
    expect(NEVER_TRANSLATED).toContain("YouTube");
  });
});
