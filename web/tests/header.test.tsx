import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SiteHeader from "@/components/SiteHeader";
import { seasonChip } from "@/lib/season";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

beforeEach(() => {
  nav.pathname = "/";
});

describe("season chip text", () => {
  it("writes the season code as two short years", () => {
    expect(seasonChip("E2026")).toBe("26/27");
    expect(seasonChip("E2009")).toBe("09/10");
    expect(seasonChip("E2099")).toBe("99/00");
  });
});

describe("site header", () => {
  it("shows the brand linking home", () => {
    render(<SiteHeader season="E2026" />);
    const brand = screen.getByRole("link", { name: /EuroLeague dashboard/ });
    expect(brand).toHaveAttribute("href", "/");
    expect(brand).toHaveTextContent("EuroLeague dashboard");
    expect(brand.querySelector(".mark svg")).not.toBeNull();
  });

  it("shows the search box with its closed list, as the mock-up marks it up", () => {
    render(<SiteHeader season="E2026" />);
    const search = screen.getByRole("searchbox", { name: "Search players and clubs" });
    expect(search).toHaveAttribute("placeholder", "Search players, clubs…");
    expect(search).toHaveAttribute("autocomplete", "off");
    expect(search.closest("form")).toBeNull();
    expect(search).toHaveAttribute("aria-controls", "site-sugg");
    expect(search).toHaveAttribute("aria-expanded", "false");
    const list = search.closest("header")!.querySelector("#site-sugg")!;
    expect(list).toHaveClass("sugg");
    expect(list).not.toBeVisible();
  });

  it("lists the six pills in order with their addresses (no Projections while predictions are hidden)", () => {
    render(<SiteHeader season="E2026" />);
    const pills = within(screen.getByRole("navigation", { name: "Main" })).getAllByRole("link");
    expect(pills.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Dashboard", "/"],
      ["Players", "/#all-players"],
      ["Round preview", "/round-preview/"],
      ["Injuries", "/injuries/"],
      ["Compare", "/compare/"],
      ["Price radar", "/prices/"],
    ]);
  });

  it("marks Dashboard, and only Dashboard, as current on the home page", () => {
    render(<SiteHeader season="E2026" />);
    const current = screen.getAllByRole("link", { current: "page" });
    expect(current.map((a) => a.textContent)).toEqual(["Dashboard"]);
  });

  it("marks the pill of the page being shown", () => {
    nav.pathname = "/prices/";
    render(<SiteHeader season="E2026" />);
    expect(screen.getAllByRole("link", { current: "page" }).map((a) => a.textContent)).toEqual(["Price radar"]);
  });

  it.each(["/round-preview/", "/round/16/"])("marks Round preview as current on %s while round 16 is the preview", (pathname) => {
    nav.pathname = pathname;
    render(<SiteHeader season="E2026" previewRound={16} />);
    expect(screen.getAllByRole("link", { current: "page" }).map((a) => a.textContent)).toEqual(["Round preview"]);
  });

  it("marks no pill on a past round's page", () => {
    nav.pathname = "/round/14/";
    render(<SiteHeader season="E2026" previewRound={16} />);
    expect(screen.queryAllByRole("link", { current: "page" })).toEqual([]);
  });

  it("scrolls the pill row so the current pill is in view", () => {
    nav.pathname = "/prices/";
    const sizes = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(700);
    const widths = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(350);
    const rects = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const box = this.matches("nav") ? { left: 0, right: 350, width: 350 } : { left: 600, right: 690, width: 90 };
      return { ...box, top: 0, bottom: 40, height: 40, x: box.left, y: 0, toJSON() {} } as DOMRect;
    });
    render(<SiteHeader season="E2026" />);
    expect(screen.getByRole("navigation", { name: "Main" }).scrollLeft).toBe(470);
    [sizes, widths, rects].forEach((spy) => spy.mockRestore());
  });

  it("shows the season from the season code, named as the season, as a label and not a button", () => {
    const { container } = render(<SiteHeader season="E2026" />);
    const chip = container.querySelector(".season")!;
    expect(chip).toHaveTextContent(/^Season 26\/27$/);
    expect(chip.tagName).toBe("SPAN");
    expect(chip).toHaveAttribute("title", "EuroLeague season");
    expect(chip.querySelector("svg")).not.toBeNull();
  });

  it("shows the light/dark button and, with accounts switched off, no Sign in link", () => {
    render(<SiteHeader season="E2026" />);
    expect(screen.getByRole("button", { name: "Switch between light and dark" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it("links to the site's X page next to the theme button, in a new tab, with no X scripts", () => {
    const { container } = render(<SiteHeader season="E2026" />);
    const x = screen.getByRole("link", { name: "Euro Fantasy Hoops on X" });
    expect(x).toHaveAttribute("href", "https://x.com/EFHoops");
    expect(x).toHaveAttribute("target", "_blank");
    expect(x).toHaveAttribute("rel", "noopener");
    expect(x.nextElementSibling).toHaveClass("langmenu");
    expect(x.nextElementSibling?.nextElementSibling).toHaveAttribute("id", "mode-toggle");
    expect(x.querySelector("svg")).not.toBeNull();
    expect(container.querySelector("script, iframe")).toBeNull();
  });

  it("has no YouTube link: the channel is linked from the footer only", () => {
    const { container } = render(<SiteHeader season="E2026" />);
    expect(screen.queryByRole("link", { name: /YouTube/ })).toBeNull();
    expect(container.querySelector('a[href*="youtube"]')).toBeNull();
  });

  // The stylesheet's grid places the header's items in source order and lifts the pill row out of
  // the header, so this order and nesting are what keep each width's layout in the mock-up's order.
  it("keeps the header's items in the mock-up's order with the pill row right after the header", () => {
    const { container } = render(<SiteHeader season="E2026" />);
    const masthead = container.firstElementChild!;
    expect(masthead).toHaveClass("masthead");
    const [header, nav] = Array.from(masthead.children);
    expect(header.tagName).toBe("HEADER");
    expect(header).toHaveClass("topbar");
    expect(nav).toHaveClass("navpills");
    expect(masthead.children).toHaveLength(2);
    const slots = Array.from(header.children).map(
      (el) => (el.id ? `#${el.id}` : `.${el.classList[0]}`),
    );
    expect(slots).toEqual([".brand", ".search", ".season", ".hdr-acts"]);
    const actions = Array.from(header.querySelector(".hdr-acts")!.children).map((el) => (el.id ? `#${el.id}` : `.${el.classList[0]}`));
    expect(actions).toEqual([".tipbtn", ".iconbtn", ".langmenu", "#mode-toggle"]);
  });
});

describe("Support the site button", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8");

  it("links to the Ko-fi page in a new tab, with a cup and the label, right of the season chip and left of the X link", () => {
    const { container } = render(<SiteHeader season="E2026" />);
    const tip = screen.getByRole("link", { name: "Support the site" });
    expect(tip).toHaveAttribute("href", "https://eurofantasyhoops.com/kofi");
    expect(tip).toHaveAttribute("target", "_blank");
    expect(tip).toHaveAttribute("rel", "noopener");
    expect(tip).toHaveClass("tipbtn", "tip-hdr");
    expect(tip.querySelector("svg.cup")).toHaveAttribute("aria-hidden", "true");
    expect(tip.querySelector(".lbl")).toHaveTextContent(/^Support the site$/);
    expect(tip.parentElement!.previousElementSibling).toHaveClass("season");
    expect(tip.nextElementSibling).toHaveAccessibleName("Euro Fantasy Hoops on X");
    expect(container.querySelector("script, iframe")).toBeNull();
  });

  it("never shows the season chip as a bare calendar icon: it keeps its words, or steps aside on a small tablet", () => {
    expect(css).toMatch(/@media \(min-width:721px\) and \(max-width:860px\)\{\s*\.topbar \.season\{display:none\}/);
    expect(css).not.toMatch(/\.season\{font-size:0/);
  });

  it("shows only the words on a wider screen, with the button's look unchanged", () => {
    expect(css).toMatch(/(?:^|\n)\.tip-hdr \.cup\{display:none\}/);
    expect(css).toMatch(/(?:^|\n)\.tipbtn\{[^}]*height:40px[^}]*color:var\(--accent-text\)[^}]*background:color-mix\(in srgb,var\(--accent\) 13%,var\(--card\)\)/);
  });

  it("shows the cup alone on a phone, keeping the label for screen readers", () => {
    const phone = css.match(/\/\* phones: the support button[^]*?@media \(max-width:720px\)\{([^@]*)\}/)![1];
    expect(phone).toContain(".tip-hdr{width:40px;padding:0;border-radius:12px}");
    expect(phone).toContain(".tip-hdr .cup{display:block;");
    expect(phone).toContain(".tip-hdr .lbl{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}");
    expect(phone).not.toMatch(/\.lbl\{display:none/);
  });
});

describe("pill row edge fade", () => {
  it("marks the side that still hides pills", () => {
    render(<SiteHeader season="E2026" />);
    const row = screen.getByRole("navigation", { name: "Main" });
    Object.defineProperty(row, "scrollWidth", { configurable: true, value: 600 });
    Object.defineProperty(row, "clientWidth", { configurable: true, value: 300 });
    fireEvent.scroll(row);
    expect(row).toHaveClass("more-r");
    expect(row).not.toHaveClass("more-l");
    row.scrollLeft = 150;
    fireEvent.scroll(row);
    expect(row).toHaveClass("more-l", "more-r");
    row.scrollLeft = 300;
    fireEvent.scroll(row);
    expect(row).toHaveClass("more-l");
    expect(row).not.toHaveClass("more-r");
  });
});
