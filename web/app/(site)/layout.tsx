import type { Viewport } from "next";
import type { ReactNode } from "react";
import SideScrollCues from "@/components/SideScrollCues";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { RSS_PATH } from "@/lib/news-rss";
import { readSiteData } from "@/lib/site-data";
import { MODE_INIT_SCRIPT } from "@/lib/theme";
import "../tokens.css";
import "../fonts.css";
import "../site.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const { meta, roundPreview } = readSiteData();
  return (
    // The head script sets data-mode before React hydrates, so the server markup never carries it.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MODE_INIT_SCRIPT }} />
        <link rel="alternate" type="application/rss+xml" href={RSS_PATH} />
      </head>
      <body>
        <div className="page">
          <SiteHeader season={meta.season} previewRound={roundPreview.round} />
          {children}
          <SiteFooter />
        </div>
        <SideScrollCues />
      </body>
    </html>
  );
}
