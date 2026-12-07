// IndexNow tells Bing and the other IndexNow search engines (Bing's index feeds ChatGPT search) which
// pages changed, so they are read again soon. The build writes a fingerprint of each page the sitemap
// lists; after each upload the deploy compares them with the live site's earlier list and sends the
// changed addresses. Imported by build scripts that Node runs directly, so this module imports only
// Node built-ins and the modules next to it.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SITE_URL } from "./page-meta.ts";

/** Public by design: IndexNow checks it against public/<key>.txt on the site. */
export const INDEXNOW_KEY = "6b931c3299fdf04c0b0fb2249c0f3dac";
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
/** Where the build puts the fingerprints in the site, so the next deploy can read the live ones. */
export const FINGERPRINTS_PATH = "data/page-fingerprints.json";

type Fingerprints = Record<string, string>;

/**
 * The words a page shows, title included. Scripts and markup are left out because every build renames
 * the script files and rewrites the React payload, which would make every page look changed.
 */
function pageText(html: string): string {
  return html
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The routes out/sitemap.xml lists, in its order: "/", "/player/<slug>/". */
function sitemapRoutes(outDir: string): string[] {
  const xml = readFileSync(path.join(outDir, "sitemap.xml"), "utf8");
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].slice(SITE_URL.length));
}

/** A SHA-256 of each sitemap page's words, by route. */
export function pageFingerprints(outDir: string): Fingerprints {
  const prints: Fingerprints = {};
  for (const route of sitemapRoutes(outDir)) {
    const html = readFileSync(path.join(outDir, route, "index.html"), "utf8");
    prints[route] = createHash("sha256").update(pageText(html)).digest("hex");
  }
  return prints;
}

/** Build step: writes the fingerprints to out/data/page-fingerprints.json. */
export function writePageFingerprints(outDir: string): void {
  const file = path.join(outDir, FINGERPRINTS_PATH);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(pageFingerprints(outDir))}\n`);
}

const isFingerprints = (value: unknown): value is Fingerprints =>
  typeof value === "object" && value !== null && !Array.isArray(value) && Object.values(value).every((v) => typeof v === "string");

/** The routes new since `previous` or with another fingerprint; every route when `previous` is no fingerprint list. */
export function changedPaths(previous: unknown, current: Fingerprints): string[] {
  const routes = Object.keys(current);
  return isFingerprints(previous) ? routes.filter((route) => previous[route] !== current[route]) : routes;
}

export function indexNowBody(routes: string[]) {
  return {
    host: new URL(SITE_URL).host,
    key: INDEXNOW_KEY,
    keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
    urlList: routes.map((route) => `${SITE_URL}${route}`),
  };
}

type Send = (url: string, init: RequestInit) => Promise<Response>;

function parsed(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Sends IndexNow the routes of `outDir` whose fingerprints differ from `previousText` (the live
 * site's list as read before the upload, or null when it could not be read). Sends nothing when
 * no page changed. `ok` is false when IndexNow did not accept the request.
 */
export async function submitChangedPages(outDir: string, previousText: string | null, send: Send): Promise<{ ok: boolean; message: string }> {
  const current = JSON.parse(readFileSync(path.join(outDir, FINGERPRINTS_PATH), "utf8")) as Fingerprints;
  const routes = changedPaths(parsed(previousText), current);
  if (routes.length === 0) return { ok: true, message: "IndexNow: no page changed, nothing sent." };
  const answer = await send(INDEXNOW_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(indexNowBody(routes)),
  });
  const pages = routes.length === 1 ? "1 changed page" : `${routes.length} changed pages`;
  return { ok: answer.ok, message: `IndexNow: ${pages} sent, answer ${answer.status}.` };
}
