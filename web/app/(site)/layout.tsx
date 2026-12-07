import type { Viewport } from "next";
import type { ReactNode } from "react";
import SideScrollCues from "@/components/SideScrollCues";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { RSS_PATH } from "@/lib/news-rss";
import { readSiteData } from "@/lib/site-data";
import { SITE_LANG } from "@/lib/language";
import { MODE_INIT_SCRIPT } from "@/lib/theme";
import "../tokens.css";
import "../fonts.css";
import "../site.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/** `notFound`: set by app/global-not-found.tsx, whose page has no address of its own in other languages. */
export default function RootLayout({ children, notFound = false }: { children: ReactNode; notFound?: boolean }) {
  const { meta, roundPreview } = readSiteData();
  return (
    // The head script sets data-mode before React hydrates, so the server markup never carries it.
    <html lang={SITE_LANG} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MODE_INIT_SCRIPT }} />
        <link rel="alternate" type="application/rss+xml" href={RSS_PATH} />
      </head>
      <body>
        <div className="page">
          <SiteHeader season={meta.season} previewRound={roundPreview.round} notFound={notFound} />
          {children}
          <SiteFooter />
        </div>
        <SideScrollCues />
      </body>
    </html>
  );
}
