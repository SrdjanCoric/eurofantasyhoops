import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import LoginRoute from "@/app/(site)/_login/page";
import { checkDeploy } from "@/lib/check-deploy";
import { LOCKED_DATA, lockedDataModule, packMemberFiles } from "@/lib/locked-package";

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

const page = (body: string) => `<!DOCTYPE html><html lang="en"><head><title>t</title></head><body>${body}</body></html>`;

function write(root: string, rel: string, text: string) {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

type Build = { root: string; out: string; data: string };

/**
 * A good build as `pnpm build` leaves it: web/ (`root`) holding out/ and the packed function in
 * .locked-data/, and the export it was built from (`data`) with its member files.
 */
function goodBuild(counts = { players: 100, clubs: 20, matches: 1 }): Build {
  const base = mkdtempSync(path.join(tmpdir(), "efh-deploy-"));
  made.push(base);
  const root = path.join(base, "web");
  const out = path.join(root, "out");
  const data = path.join(base, "site-data");
  for (const name of ["projections.json", "compare.json", "prices.json", "round-picks.json"]) {
    write(data, `member/${name}`, JSON.stringify({ file: name, numbers: [1, 2, 3] }));
  }
  write(data, "member/shots/p1.json", JSON.stringify({ shots: [] }));
  for (const rel of ["index.html", "404.html", "privacy/index.html", "about/index.html"]) write(out, rel, page(rel));
  write(out, "sitemap.xml", "<urlset></urlset>");
  write(out, "robots.txt", "User-agent: *\n");
  for (let i = 0; i < counts.players; i += 1) write(out, `player/p${i}/index.html`, page(`player ${i}`));
  for (let i = 0; i < counts.clubs; i += 1) write(out, `club/c${i}/index.html`, page(`club ${i}`));
  for (let i = 0; i < counts.matches; i += 1) write(out, `match/E2026-${i + 1}/index.html`, page(`match ${i}`));
  write(root, `${LOCKED_DATA}/index.js`, lockedDataModule(packMemberFiles(data)));
  return { root, out, data };
}

const check = (b: Build) => checkDeploy(b.out, b.data, b.root);

describe("the last look before the upload", () => {
  it("passes a good build", () => {
    expect(check(goodBuild())).toEqual([]);
  });

  it.each(["index.html", "404.html", "sitemap.xml", "robots.txt", "privacy/index.html", "about/index.html"])(
    "fails when %s is missing (a half-built site)",
    (rel) => {
      const b = goodBuild();
      rmSync(path.join(b.out, rel));
      expect(check(b)).toEqual([`${rel}: missing`]);
    },
  );

  it("fails a build with fewer than 100 player pages, 20 club pages or no match page (a build from empty data)", () => {
    expect(check(goodBuild({ players: 99, clubs: 20, matches: 1 }))).toEqual(["player/: 99 pages, at least 100 expected"]);
    expect(check(goodBuild({ players: 100, clubs: 19, matches: 1 }))).toEqual(["club/: 19 pages, at least 20 expected"]);
    expect(check(goodBuild({ players: 100, clubs: 20, matches: 0 }))).toEqual(["match/: 0 pages, at least 1 expected"]);
  });

  it("counts only folders that hold a page", () => {
    const b = goodBuild({ players: 99, clubs: 20, matches: 1 });
    write(b.out, "player/not-a-page/index.txt", "x");
    expect(check(b)).toEqual(["player/: 99 pages, at least 100 expected"]);
  });

  it("fails when the public files hold a member file by its path or by its bytes (locked numbers in public files)", () => {
    const byPath = goodBuild();
    write(byPath.out, "member/compare.json", "{}");
    expect(check(byPath)).toEqual(["member/compare.json: is in a member folder"]);

    const byBytes = goodBuild();
    write(byBytes.out, "data/p.json", JSON.stringify({ file: "prices.json", numbers: [1, 2, 3] }));
    expect(check(byBytes)).toEqual(["data/p.json: is a copy of member/prices.json"]);
  });

  it("fails when the packed function is missing (member blocks would be dead)", () => {
    const b = goodBuild();
    rmSync(path.join(b.root, LOCKED_DATA), { recursive: true });
    expect(check(b)).toEqual([`${LOCKED_DATA}/index.js: missing, so the function would serve no member file`]);
  });

  it.each(["projections.json", "compare.json", "prices.json"])("fails when the packed function lacks %s", (name) => {
    const b = goodBuild();
    rmSync(path.join(b.data, "member", name));
    write(b.root, `${LOCKED_DATA}/index.js`, lockedDataModule(packMemberFiles(b.data)));
    expect(check(b)).toEqual([`${LOCKED_DATA}/index.js: does not pack ${name}`]);
  });

  it("fails when a page was built without the Supabase settings, and only the HTML counts", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    const unset = renderToStaticMarkup(createElement(LoginRoute));
    expect(unset).toContain("Sign-in is not set up on this build.");

    const b = goodBuild();
    write(b.out, "login/index.html", page(unset));
    expect(check(b)).toEqual(["login/index.html: says sign-in is not set up, so the Supabase settings were not passed to the build"]);

    const scriptOnly = goodBuild();
    write(scriptOnly.out, "_next/static/chunks/login.js", `"Sign-in is not set up on this build."`);
    write(scriptOnly.out, "login/index.txt", "Sign-in is not set up on this build.");
    expect(check(scriptOnly)).toEqual([]);
  });

  it("names every problem of a build at once", () => {
    const b = goodBuild({ players: 0, clubs: 0, matches: 0 });
    rmSync(path.join(b.out, "robots.txt"));
    expect(check(b)).toEqual([
      "robots.txt: missing",
      "player/: 0 pages, at least 100 expected",
      "club/: 0 pages, at least 20 expected",
      "match/: 0 pages, at least 1 expected",
    ]);
  });
});

describe("the check:deploy script", () => {
  const run = (b: Build) =>
    spawnSync(process.execPath, [path.resolve("scripts", "check-deploy.ts"), b.out], {
      encoding: "utf8",
      env: { ...process.env, SITE_DATA_DIR: b.data },
    });

  it("exits 0 on a good build, reading out/'s parent for the packed function and SITE_DATA_DIR for the export", () => {
    const result = run(goodBuild());
    expect([result.status, result.stderr]).toEqual([0, ""]);
  });

  it("exits 1 and names each problem", () => {
    const b = goodBuild();
    rmSync(path.join(b.out, "404.html"));
    const result = run(b);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("404.html: missing");
  });
});
