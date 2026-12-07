import type { Metadata, Viewport } from "next";
import SiteLayout, { viewport as siteViewport } from "./(site)/layout";
import NotFound, { metadata as notFoundMetadata } from "./(site)/not-found";

export const metadata: Metadata = notFoundMetadata;
export const viewport: Viewport = siteViewport;

/**
 * Any unknown address, written to 404.html. The site pages and the admin pages have root layouts of
 * their own, so this page wraps the not-found page in the site layout itself: header, footer and
 * theme script, as on every other site page.
 */
export default function GlobalNotFound() {
  return (
    <SiteLayout notFound>
      <NotFound />
    </SiteLayout>
  );
}
