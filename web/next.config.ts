import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  // The site pages and the admin pages have root layouts of their own, so the 404 page is
  // app/global-not-found.tsx, which wraps itself in the site layout.
  experimental: { globalNotFound: true },
};

export default config;
