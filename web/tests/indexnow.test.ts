import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  changedPaths,
  FINGERPRINTS_PATH,
  INDEXNOW_ENDPOINT,
  INDEXNOW_KEY,
  indexNowBody,
  pageFingerprints,
  submitChangedPages,
  writePageFingerprints,
} from "@/lib/indexnow";

const SITE = "https://eurofantasyhoops.com";
const SCRIPTS = path.resolve("scripts");
const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const page = (body: string, script = "") =>
  `<!DOCTYPE html><html lang="en"><head><title>T</title><script src="/_next/${script}.js"></script></head><body>${body}<script>self.__next_f.push(["${script}"])</script></body></html>`;

/** A built site: out/ with a sitemap naming `paths` and a page for each path in `pages`. */
function built(pages: Record<string, string>, paths = Object.keys(pages)) {
  const out = mkdtempSync(path.join(tmpdir(), "efh-indexnow-"));
  made.push(out);
  writeFileSync(
    path.join(out, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `<url>\n<loc>${SITE}${p}</loc>\n</url>`).join("\n")}\n</urlset>\n`,
  );
  for (const [route, html] of Object.entries(pages)) {
    mkdirSync(path.join(out, route), { recursive: true });
    writeFileSync(path.join(out, route, "index.html"), html);
  }
  return out;
}

describe("the IndexNow key", () => {
  it("is served as its own text file at the site's root, as IndexNow checks it", () => {
    expect(INDEXNOW_KEY).toMatch(/^[0-9a-f]{32}$/);
    expect(readFileSync(path.resolve("public", `${INDEXNOW_KEY}.txt`), "utf8")).toBe(INDEXNOW_KEY);
  });
});

describe("page fingerprints", () => {
  it("fingerprint every page the sitemap lists by what it says, not by its scripts or markup", () => {
    const out = built({ "/": page("<h1>Home</h1>"), "/player/a/": page("<p>A <b>12.0</b></p>") });
    const first = pageFingerprints(out);
    expect(Object.keys(first)).toEqual(["/", "/player/a/"]);
    expect(first["/"]).toMatch(/^[0-9a-f]{64}$/);

    // A new build changes every script name and the React payload but not the words.
    const rebuilt = built({ "/": page("<h1 class=\"x\">Home</h1>", "b2"), "/player/a/": page("<p>A  <i>12.0</i></p>", "b2") });
    expect(pageFingerprints(rebuilt)).toEqual(first);

    const changed = built({ "/": page("<h1>Home</h1>"), "/player/a/": page("<p>A <b>14.0</b></p>") });
    expect(pageFingerprints(changed)["/player/a/"]).not.toBe(first["/player/a/"]);
    expect(pageFingerprints(changed)["/"]).toBe(first["/"]);
  });

  it("leave out a built page the sitemap does not list", () => {
    const out = built({ "/": page("Home"), "/admin/team-card/": page("Owner") }, ["/"]);
    expect(Object.keys(pageFingerprints(out))).toEqual(["/"]);
  });

  it("are written into the site at data/page-fingerprints.json by a build step", () => {
    expect(FINGERPRINTS_PATH).toBe("data/page-fingerprints.json");
    const out = built({ "/": page("Home") });
    writePageFingerprints(out);
    expect(JSON.parse(readFileSync(path.join(out, FINGERPRINTS_PATH), "utf8"))).toEqual(pageFingerprints(out));

    const again = built({ "/": page("Home") });
    const result = spawnSync(process.execPath, [path.join(SCRIPTS, "page-fingerprints.ts"), again], { encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(path.join(again, FINGERPRINTS_PATH), "utf8"))).toEqual(pageFingerprints(out));
  });
});

describe("the changed pages", () => {
  const now = { "/": "1", "/player/a/": "2", "/player/b/": "3" };

  it("are the pages that are new or whose fingerprint differs from the live site's", () => {
    expect(changedPaths({ "/": "1", "/player/a/": "9", "/player/gone/": "4" }, now)).toEqual(["/player/a/", "/player/b/"]);
    expect(changedPaths(now, now)).toEqual([]);
  });

  it("are every page when the live site has no readable list (the first deploy, or a failed read)", () => {
    for (const previous of [null, "not json", ["/"], { "/": 1 }]) expect(changedPaths(previous, now)).toEqual(Object.keys(now));
  });
});

describe("the IndexNow request", () => {
  it("names the host, the key and its file, and the full address of each page", () => {
    expect(indexNowBody(["/", "/player/a/"])).toEqual({
      host: "eurofantasyhoops.com",
      key: INDEXNOW_KEY,
      keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`,
      urlList: [`${SITE}/`, `${SITE}/player/a/`],
    });
    expect(INDEXNOW_ENDPOINT).toBe("https://api.indexnow.org/indexnow");
  });

  it("posts only the changed pages, as JSON, and says how many and what IndexNow answered", async () => {
    const out = built({ "/": page("Home"), "/player/a/": page("A") });
    writePageFingerprints(out);
    const live = { ...pageFingerprints(out), "/player/a/": "old" };
    const send = vi.fn(async () => new Response(null, { status: 202 }));

    const said = await submitChangedPages(out, JSON.stringify(live), send);

    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(INDEXNOW_ENDPOINT);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json; charset=utf-8" });
    expect(JSON.parse(init.body as string)).toEqual(indexNowBody(["/player/a/"]));
    expect(said).toEqual({ ok: true, message: "IndexNow: 1 changed page sent, answer 202." });
  });

  it("sends nothing when no page changed", async () => {
    const out = built({ "/": page("Home") });
    writePageFingerprints(out);
    const send = vi.fn();
    const said = await submitChangedPages(out, JSON.stringify(pageFingerprints(out)), send);
    expect(send).not.toHaveBeenCalled();
    expect(said).toEqual({ ok: true, message: "IndexNow: no page changed, nothing sent." });
  });

  it("reports a refused request as a failure, with the answer", async () => {
    const out = built({ "/": page("Home"), "/player/a/": page("A") });
    writePageFingerprints(out);
    const send = vi.fn(async () => new Response(null, { status: 403 }));
    expect(await submitChangedPages(out, null, send)).toEqual({ ok: false, message: "IndexNow: 2 changed pages sent, answer 403." });
  });
});

describe("the deploy's IndexNow command", () => {
  it("reads out/ in its working folder and the saved live list, and sends nothing when no page changed", () => {
    const web = mkdtempSync(path.join(tmpdir(), "efh-indexnow-web-"));
    made.push(web);
    const out = built({ "/": page("Home") });
    writePageFingerprints(out);
    mkdirSync(path.join(web, "out"));
    for (const rel of ["sitemap.xml", "index.html", FINGERPRINTS_PATH]) {
      mkdirSync(path.dirname(path.join(web, "out", rel)), { recursive: true });
      writeFileSync(path.join(web, "out", rel), readFileSync(path.join(out, rel)));
    }
    const live = path.join(web, "live.json");
    writeFileSync(live, readFileSync(path.join(out, FINGERPRINTS_PATH)));

    const result = spawnSync(process.execPath, [path.join(SCRIPTS, "indexnow.ts"), live], { cwd: web, encoding: "utf8" });

    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("IndexNow: no page changed, nothing sent.\n");
  });
});
