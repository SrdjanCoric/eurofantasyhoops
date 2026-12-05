import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";
import { sitemapPaths } from "@/lib/sitemap";

export const dynamic = "force-static";

/** /sitemap.xml, built from the site data at build time. */
export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapPaths(readSiteData()).map((path) => ({ url: `${SITE_URL}${path}` }));
}
