import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/page-meta";

export const dynamic = "force-static";

/** /robots.txt: everything is open except /api/, where the unused locked-data function still answers, and the owner's /admin/ tools. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
