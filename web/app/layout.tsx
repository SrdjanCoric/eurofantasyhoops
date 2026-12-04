import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { readSiteData } from "@/lib/site-data";
import { MODE_INIT_SCRIPT } from "@/lib/theme";
import "./tokens.css";
import "./fonts.css";
import "./site.css";

export const metadata: Metadata = {
  title: "EuroLeague Fantasy Dashboard | Euro Fantasy Hoops",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const { meta } = readSiteData();
  return (
    // The head script sets data-mode before React hydrates, so the server markup never carries it.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MODE_INIT_SCRIPT }} />
      </head>
      <body>
        <div className="page">
          <SiteHeader season={meta.season} />
          {children}
          <SiteFooter />
        </div>
      </body>
    </html>
  );
}
