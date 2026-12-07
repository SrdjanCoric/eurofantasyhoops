import { rmSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import PrivacyRoute, { metadata } from "@/app/(site)/privacy/page";
import { checkHtml } from "@/lib/check-html";
import { sitemapPaths } from "@/lib/sitemap";
import { sampleData } from "./standings-helpers";
import { builtTextPage, layoutHtml, parse, squash } from "./text-page-helpers";

vi.mock("next/navigation", () => ({ usePathname: () => "/privacy/" }));

const SITE = "https://eurofantasyhoops.com";
const page = () => parse(layoutHtml(<PrivacyRoute />));
const main = () => page().querySelector("main")!;

/** Each section's heading and its text, in page order. */
function sections(): [string, string][] {
  return [...main().querySelectorAll("section")].map((s) => [squash(s.querySelector("h2")?.textContent), squash(s.textContent)]);
}
const section = (heading: string) => sections().find(([h]) => h === heading)?.[1] ?? "";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("the privacy page", () => {
  it("has its title, description and canonical address", () => {
    expect(metadata.title).toBe("Privacy | Euro Fantasy Hoops");
    expect(metadata.description).toBe("What Euro Fantasy Hoops stores about you, where it is kept and how to delete it.");
    expect(metadata.alternates?.canonical).toBe(`${SITE}/privacy/`);
  });

  it("has one heading, Privacy, and a hand-written Last changed date under it", () => {
    expect([...page().querySelectorAll("h1")].map((h) => squash(h.textContent))).toEqual(["Privacy"]);
    const changed = [...main().querySelectorAll("p")].find((p) => squash(p.textContent).startsWith("Last changed"))!;
    expect(squash(changed.textContent)).toBe("Last changed 5 December 2026");
    expect(changed.querySelector("time")?.getAttribute("datetime")).toBe("2026-12-05");
  });

  it("uses the normal header and footer, without the status bar or the fixtures strip", () => {
    const doc = page();
    expect(doc.querySelector("header")).not.toBeNull();
    expect(doc.querySelector("footer .legal")).not.toBeNull();
    expect(doc.querySelector('.statusbar, [aria-label="Fixtures"]')).toBeNull();
  });

  it("has the six sections in order", () => {
    expect(sections().map(([h]) => h)).toEqual([
      "Short version",
      "What stays in your browser",
      "Who else is involved",
      "How long we keep it",
      "Removing what is kept",
      "Contact",
    ]);
  });

  it("gives the short version: no ads, newsletters, tracking or analytics; no accounts, no sign-in, no email; everything open", () => {
    const text = section("Short version");
    for (const phrase of ["No ads", "no newsletters", "no tracking", "no analytics", "no accounts and no sign-in", "do not collect your email address", "open to everyone"]) {
      expect(text).toContain(phrase);
    }
  });

  it("lists only the browser's followed players, theme and open sections, kept on the device, and no cookies", () => {
    const text = section("What stays in your browser");
    for (const phrase of ["local storage", "on your device", "never sent to us", "light or dark", "the players you follow", "opened or closed on a phone", "no cookies of its own"]) {
      expect(text).toContain(phrase);
    }
  });

  it("names only Cloudflare, as the host", () => {
    const text = section("Who else is involved");
    for (const phrase of ["Cloudflare hosts the site", "IP address", "the pages you ask for"]) {
      expect(text).toContain(phrase);
    }
    expect(main().textContent).not.toMatch(/Supabase|Google|email-sending|Resend/);
  });

  it("keeps nothing about the visitor, and leaves hosting logs to Cloudflare's policy", () => {
    const text = section("How long we keep it");
    expect(text).toContain("We keep nothing about you");
    expect(text).toContain("Cloudflare");
    expect(text).toContain("its own policy");
    expect(text).toContain("until you clear it");
  });

  it("explains removing what is kept: a second star press, or clearing site data", () => {
    const text = section("Removing what is kept");
    for (const phrase of ["star", "clear", "site data"]) {
      expect(text).toContain(phrase);
    }
  });

  it("never mentions an account, signing in, an emailed link, a plan or locked numbers except to say there are none", () => {
    const text = squash(main().textContent);
    expect(text.replace("There are no accounts and no sign-in.", "")).not.toMatch(/account|sign[ -]?in|signed|password|plan\b|locked|member|unlock/i);
    expect(main().querySelector('a[href^="/account"], a[href^="/login"]')).toBeNull();
  });

  it("gives the contact address as a mail link and no other address", () => {
    const contact = [...main().querySelectorAll("section")].find((s) => squash(s.querySelector("h2")?.textContent) === "Contact")!;
    const mail = contact.querySelector('a[href^="mailto:"]')!;
    expect([mail.getAttribute("href"), squash(mail.textContent)]).toEqual(["mailto:privacy@eurofantasyhoops.com", "privacy@eurofantasyhoops.com"]);
    const addresses = new Set(main().textContent!.match(/[\w.+-]+@[\w-]+\.[\w.]+/g));
    expect([...addresses]).toEqual(["privacy@eurofantasyhoops.com"]);
  });

  it("is reached from the footer and listed in the sitemap", () => {
    expect([...page().querySelectorAll("footer a")].filter((a) => a.getAttribute("href") === "/privacy/").map((a) => a.textContent)).toEqual(["Privacy"]);
    expect(sitemapPaths(sampleData())).toContain("/privacy/");
  });

  it("passes every check:html rule as a known page type", async () => {
    const dir = builtTextPage("/privacy/", metadata, <PrivacyRoute />);
    dirs.push(dir);
    expect(await checkHtml(dir)).toEqual([]);
  });
});
