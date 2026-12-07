import { robotsTxt } from "@/lib/robots";

/** A static export renders a route handler to a file only when it is marked static. */
export const dynamic = "force-static";

/** /robots.txt, written as text because Next's robots file has no Content-Signal line. */
export function GET(): Response {
  return new Response(robotsTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
