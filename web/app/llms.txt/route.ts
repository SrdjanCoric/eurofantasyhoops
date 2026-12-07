import { llmsTxt } from "@/lib/llms";
import { readSiteData } from "@/lib/site-data";

/** A static export renders a route handler to a file only when it is marked static. */
export const dynamic = "force-static";

/** /llms.txt: the guide for AI tools, written by the build. */
export function GET(): Response {
  return new Response(llmsTxt(readSiteData()), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
