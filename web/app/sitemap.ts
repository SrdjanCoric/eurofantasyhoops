import type { MetadataRoute } from "next";
import { SITE_LANGS } from "@/lib/language";
import { languageAlternates, pageUrl } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";
import { sitemapPaths } from "@/lib/sitemap";

export const dynamic = "force-static";

/** /sitemap.xml, built from the site data at build time: every page in every finished language, each with its other languages. */
export default function sitemap(): MetadataRoute.Sitemap {
  const paths = sitemapPaths(readSiteData());
  return SITE_LANGS.flatMap((lang) => paths.map((path) => ({ url: pageUrl(path, lang), alternates: { languages: languageAlternates(path) } })));
}
