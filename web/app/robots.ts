import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/page-meta";

export const dynamic = "force-static";

/** /robots.txt: everything is open except the account and sign-in pages and /api/, where locked data is served. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/account/", "/login/", "/api/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
