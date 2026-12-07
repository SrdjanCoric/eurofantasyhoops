import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RootLayout from "@/app/(site)/layout";
import { SITE_URL } from "@/lib/page-meta";

/** A route's page inside the site layout, as static HTML. */
export function layoutHtml(page: ReactNode): string {
  return renderToStaticMarkup(<RootLayout>{page}</RootLayout>);
}

export const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");

export const squash = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

const attr = (value: unknown) => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** The head tags Next writes from a page's metadata: title, description, canonical address, other languages and share tags. */
function headTags(metadata: Metadata): string {
  const og = (metadata.openGraph ?? {}) as Record<string, unknown>;
  const image = (og.images as { url: string }[] | undefined)?.[0]?.url;
  const twitter = (metadata.twitter ?? {}) as Record<string, unknown>;
  const ogTags: [string, unknown][] = [
    ["og:title", og.title],
    ["og:description", og.description],
    ["og:url", og.url],
    ["og:type", og.type],
    ["og:site_name", og.siteName],
    ["og:image", image],
  ];
  return [
    `<title>${String(metadata.title)}</title>`,
    `<meta name="description" content="${attr(metadata.description)}"/>`,
    `<link rel="canonical" href="${attr(metadata.alternates?.canonical)}"/>`,
    ...Object.entries(metadata.alternates?.languages ?? {}).map(([lang, href]) => `<link rel="alternate" hreflang="${lang}" href="${attr(href)}"/>`),
    ...ogTags.filter(([, v]) => v !== undefined).map(([k, v]) => `<meta property="${k}" content="${attr(v)}"/>`),
    twitter.card === undefined ? "" : `<meta name="twitter:card" content="${attr(twitter.card)}"/>`,
    (metadata.robots as { index?: boolean } | undefined)?.index === false ? '<meta name="robots" content="noindex"/>' : "",
  ].join("");
}

/**
 * An output folder holding one built page at `route` and a sitemap listing it (unless `listed` is
 * false), for check:html. The layout's markup has the head tags of `metadata` added, as Next adds
 * them in the build.
 */
export function builtTextPage(route: string, metadata: Metadata, page: ReactNode, { listed = true } = {}): string {
  const dir = mkdtempSync(path.join(tmpdir(), "efh-text-"));
  const file = path.join(dir, route.slice(1), "index.html");
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `<!DOCTYPE html>${layoutHtml(page).replace("<head>", `<head>${headTags(metadata)}`)}`);
  writeFileSync(
    path.join(dir, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${listed ? `<url><loc>${SITE_URL}${route}</loc></url>` : ""}</urlset>`,
  );
  return dir;
}
