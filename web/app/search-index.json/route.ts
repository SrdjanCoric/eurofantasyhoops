import { imageSrc } from "@/lib/images";
import { buildSearchIndex } from "@/lib/search";
import { readSiteData } from "@/lib/site-data";

/** A static export renders a route handler to a file only when it is marked static. */
export const dynamic = "force-static";

/** /search-index.json: every player and club the header search can find, written by the build. */
export function GET(): Response {
  return Response.json(buildSearchIndex(readSiteData(), (file) => imageSrc(file)));
}
