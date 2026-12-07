import { SITE_URL } from "./page-meta.ts";

/**
 * Crawlers named so the file says in so many words that search engines and AI assistants are
 * welcome: their search and live-fetch agents, and their training crawlers (the owner allows both).
 */
const NAMED_CRAWLERS = [
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "Claude-SearchBot",
  "Claude-User",
  "ClaudeBot",
  "anthropic-ai",
  "Claude-Web",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot",
  "Applebot-Extended",
  "CCBot",
  "Amazonbot",
  "meta-externalagent",
];

/**
 * /robots.txt: one group, so a crawler named in it reads the same rules as every other. Everything
 * is open except /api/, where the unused locked-data function still answers, and the owner's
 * /admin/ tools. Content-Signal is Cloudflare's line for what the content may be used for.
 */
export function robotsTxt(): string {
  return [
    ...["*", ...NAMED_CRAWLERS].map((agent) => `User-agent: ${agent}`),
    "Content-Signal: search=yes, ai-input=yes, ai-train=yes",
    "Allow: /",
    "Disallow: /api/",
    "Disallow: /admin/",
    "",
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    "",
  ].join("\n");
}
