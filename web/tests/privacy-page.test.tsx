import { rmSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import PrivacyRoute, { metadata } from "@/app/privacy/page";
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

  it("has the seven sections in order", () => {
    expect(sections().map(([h]) => h)).toEqual([
      "Short version",
      "What an account stores",
      "What stays in your browser",
      "Who else is involved",
      "How long we keep it",
      "Deleting your account",
      "Contact",
    ]);
  });

  it("gives the short version: no ads, newsletters, tracking or analytics; no account needed to read", () => {
    const text = section("Short version");
    for (const phrase of ["No ads", "no newsletters", "no tracking", "no analytics", "without an account", "only unlocks some tools"]) {
      expect(text).toContain(phrase);
    }
  });

  it("lists what an account stores, Google's identity fields, and no password", () => {
    const text = section("What an account stores");
    for (const phrase of [
      "email address",
      "the date the account was made",
      "your plan",
      "free plan",
      "the players you follow",
      "Google",
      "your name",
      "profile picture",
      "Google account id",
      "shows none of these except your email",
      "Nothing else",
      "no password",
    ]) {
      expect(text).toContain(phrase);
    }
  });

  it("lists what stays in the browser and says the site sets no cookies of its own", () => {
    const text = section("What stays in your browser");
    for (const phrase of [
      "local storage",
      "never sent to us",
      "light or dark",
      "opened or closed on a phone",
      "players you follow while you are not signed in",
      "sign-in session",
      "no cookies of its own",
    ]) {
      expect(text).toContain(phrase);
    }
  });

  it("names Supabase, Cloudflare and Google, and the email sender by its role", () => {
    const text = section("Who else is involved");
    for (const phrase of ["Supabase", "in the EU", "Cloudflare", "locked numbers", "IP address", "Google", "only if you choose", "email-sending service", "sign-in links", "only to provide that service"]) {
      expect(text).toContain(phrase);
    }
  });

  it("keeps data until the account is deleted, and leaves hosting logs to Cloudflare's policy", () => {
    const text = section("How long we keep it");
    expect(text).toContain("until you delete");
    expect(text).toContain("Cloudflare");
    expect(text).toContain("its own policy");
  });

  it("explains deleting the account on /account/, by mail, and clearing site data", () => {
    const text = section("Deleting your account");
    for (const phrase of ["Delete account", "your email, your followed players and your settings for good", "write to", "clear", "site data"]) {
      expect(text).toContain(phrase);
    }
    const links = [...main().querySelectorAll("section")].find((s) => squash(s.querySelector("h2")?.textContent) === "Deleting your account")!.querySelectorAll("a");
    expect([...links].map((a) => a.getAttribute("href"))).toContain("/account/");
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

  it("passes every check:html rule as a known page type", () => {
    const dir = builtTextPage("/privacy/", metadata, <PrivacyRoute />);
    dirs.push(dir);
    expect(checkHtml(dir)).toEqual([]);
  });
});
