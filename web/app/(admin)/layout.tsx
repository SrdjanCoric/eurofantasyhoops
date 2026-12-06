import type { Viewport } from "next";
import type { ReactNode } from "react";
import "../fonts.css";
import "./admin.css";

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

/**
 * The frame of the owner's tools under /admin/: a bare dark page with the site's own Rubik, and no
 * site header, footer, menu or light/dark theme script. Cloudflare Access guards /admin/* on the live
 * domain; the pages add no sign-in of their own.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
