import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sitemap from "@/app/sitemap";
import LanguageMenu from "@/components/LanguageMenu";
import { SITE_LANGS } from "@/lib/language";
import { pageMetadata, pageUrl } from "@/lib/page-meta";

const nav = vi.hoisted(() => ({ pathname: "/player/moses-wright/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

const SITE = "https://eurofantasyhoops.com";
const linksOf = (root: HTMLElement) => within(root).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("hreflang")]);

beforeEach(() => {
  nav.pathname = "/player/moses-wright/";
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("the language menu", () => {
  it("lists English and every finished language, each opening this same page in that language", () => {
    const { container } = render(<LanguageMenu />);
    expect(SITE_LANGS).toEqual(["en", "sr"]);
    expect(linksOf(container)).toEqual([
      ["English", "/player/moses-wright/", "en"],
      ["Srpski", "/sr/player/moses-wright/", "sr"],
    ]);
    expect(screen.getByRole("link", { name: "English" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "Srpski" })).not.toHaveAttribute("aria-current");
    expect(container.querySelector("summary")).toHaveAttribute("aria-label", "Language");
  });

  it("adds the closing slash the site's paths carry", () => {
    nav.pathname = "/injuries";
    const { container } = render(<LanguageMenu />);
    expect(linksOf(container).map(([, href]) => href)).toEqual(["/injuries/", "/sr/injuries/"]);
  });

  it("on the not-found page links each language's dashboard, never an address that does not exist", () => {
    nav.pathname = "/no-such-page/";
    const { container } = render(<LanguageMenu home />);
    expect(linksOf(container).map(([, href]) => href)).toEqual(["/", "/sr/"]);
  });

  it("in the Serbian build reads the path without its /sr prefix and marks Serbian as the current language", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_LANG", "sr");
    vi.resetModules();
    const Menu = (await import("@/components/LanguageMenu")).default as ComponentType;
    nav.pathname = "/club/bas/";
    const { container } = render(<Menu />);
    expect(linksOf(container)).toEqual([
      ["English", "/club/bas/", "en"],
      ["Srpski", "/sr/club/bas/", "sr"],
    ]);
    expect(within(container).getByRole("link", { name: "Srpski" })).toHaveAttribute("aria-current", "true");
    expect(container.querySelector("summary")).toHaveAttribute("aria-label", "Jezik");
  });

  it("is plain links: no redirect, and nothing is saved in the browser when it is opened or used", () => {
    const saved = vi.spyOn(Storage.prototype, "setItem");
    const cookie = vi.spyOn(document, "cookie", "set");
    const { container } = render(<LanguageMenu />);
    fireEvent.click(container.querySelector("summary")!);
    fireEvent.click(screen.getByRole("link", { name: "Srpski" }));
    expect(saved).not.toHaveBeenCalled();
    expect(cookie).not.toHaveBeenCalled();
    expect(container.querySelector("script, meta, form, button")).toBeNull();
  });

  it("sits in the site header of every page, before the theme button", async () => {
    const Layout = (await import("@/app/(site)/layout")).default as ComponentType<{ children: ReactNode }>;
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(<Layout>{null}</Layout>), "text/html");
    const menu = doc.querySelector("header .hdr-acts .langmenu");
    expect(menu).not.toBeNull();
    expect(menu?.nextElementSibling?.id).toBe("mode-toggle");
    // No automatic redirect: nothing in the page head sends a visitor to another language.
    expect(doc.querySelector('meta[http-equiv="refresh"]')).toBeNull();
    expect([...doc.querySelectorAll("script")].map((s) => s.textContent).join("")).not.toMatch(/navigator\.language|location\.(replace|assign|href\s*=)/);
  });
});

describe("telling search engines about every language", () => {
  it("says the page's language in <html lang>: en in the English build, sr in the Serbian build", async () => {
    const english = (await import("@/app/(site)/layout")).default as (props: { children: ReactNode }) => ReactNode;
    expect(renderToStaticMarkup(<>{english({ children: null })}</>)).toMatch(/^<html lang="en"/);
    vi.stubEnv("NEXT_PUBLIC_SITE_LANG", "sr");
    vi.resetModules();
    const serbian = (await import("@/app/(site)/layout")).default as (props: { children: ReactNode }) => ReactNode;
    expect(renderToStaticMarkup(<>{serbian({ children: null })}</>)).toMatch(/^<html lang="sr"/);
  });

  it("links each page to the same page in every finished language, with English as x-default", async () => {
    const meta = pageMetadata({ title: "T", description: "D", path: "/club/bas/" });
    expect(meta.alternates).toEqual({
      canonical: `${SITE}/club/bas/`,
      languages: { en: `${SITE}/club/bas/`, sr: `${SITE}/sr/club/bas/`, "x-default": `${SITE}/club/bas/` },
    });
    vi.stubEnv("NEXT_PUBLIC_SITE_LANG", "sr");
    vi.resetModules();
    const serbian = await import("@/lib/page-meta");
    const sr = serbian.pageMetadata({ title: "T", description: "D", path: "/club/bas/" });
    expect(sr.alternates?.canonical).toBe(`${SITE}/sr/club/bas/`);
    expect(sr.alternates?.languages).toEqual(meta.alternates?.languages);
    expect((sr.openGraph as { url?: string }).url).toBe(`${SITE}/sr/club/bas/`);
  });

  it("lists every language version in the sitemap, each with its other languages", () => {
    const entries = sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls).toContain(`${SITE}/injuries/`);
    expect(urls).toContain(`${SITE}/sr/injuries/`);
    expect(urls).toContain(`${SITE}/sr/`);
    expect(urls.filter((u) => u.startsWith(`${SITE}/sr/`))).toHaveLength(urls.length / 2);
    const serbian = entries.find((e) => e.url === `${SITE}/sr/player/moses-wright/`);
    expect(serbian?.alternates?.languages).toEqual({
      en: pageUrl("/player/moses-wright/", "en"),
      sr: pageUrl("/player/moses-wright/", "sr"),
      "x-default": pageUrl("/player/moses-wright/", "en"),
    });
  });
});
