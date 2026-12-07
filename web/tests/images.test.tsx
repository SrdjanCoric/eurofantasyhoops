import { readFileSync } from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ClubCrest, { clubInitials } from "@/components/ClubCrest";
import PlayerPhoto, { playerInitials } from "@/components/PlayerPhoto";

const MOCKUP_CSS = readFileSync(path.resolve("..", "design", "mockup", "site.css"), "utf8");
const SITE_CSS = readFileSync(path.resolve("app", "site.css"), "utf8");
const TOKENS_CSS = readFileSync(path.resolve("app", "tokens.css"), "utf8");

/** Every top-level `selector{...}` rule for exactly this selector, in order. */
function rules(css: string, selector: string): string[] {
  const found: string[] = [];
  const pattern = new RegExp(`(^|[}\\s])${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{[^}]*\\}`, "g");
  for (const match of css.matchAll(pattern)) found.push(match[0].replace(/^[}\s]/, ""));
  return found;
}

const only = (container: HTMLElement) => {
  expect(container.children).toHaveLength(1);
  return container.firstElementChild as HTMLElement;
};

describe("player photo", () => {
  it("shows the picture with empty alternative text when there is a file", () => {
    const el = only(render(<PlayerPhoto name="Sasha Vezenkov" src="/images/players/011196.png" />).container);
    expect(el.tagName).toBe("IMG");
    expect(el).toHaveAttribute("src", "/images/players/011196.png");
    expect(el).toHaveAttribute("alt", "");
    expect(el.className).toBe("av");
  });

  it("shows the initials placeholder when there is no file", () => {
    const el = only(render(<PlayerPhoto name="Sasha Vezenkov" src={null} />).container);
    expect(el.tagName).toBe("SPAN");
    expect(el.className).toBe("av ph");
    expect(el).toHaveTextContent(/^SV$/);
    expect(el).toHaveAttribute("aria-hidden", "true");
  });

  it.each([
    ["sm", "av sm", "av ph sm"],
    ["lg", "av lg", "av ph lg"],
    ["sq", "av sq", "av ph sq"],
  ] as const)("takes the mock-up size %s", (size, picture, placeholder) => {
    expect(only(render(<PlayerPhoto name="A B" src="/x.png" size={size} />).container).className).toBe(picture);
    expect(only(render(<PlayerPhoto name="A B" src={null} size={size} />).container).className).toBe(placeholder);
  });

  it.each([
    ["Sasha Vezenkov", "SV"],
    ["Wade Baldwin IV", "WB"],
    ["Mckinley Wright IV", "MW"],
    ["Neymar", "N"],
    ["šarūnas jasikevičius", "ŠJ"],
    ["  Nando   De Colo ", "ND"],
  ])("takes the first letter of the first two words of %j", (name, initials) => {
    expect(playerInitials(name)).toBe(initials);
  });
});

describe("club crest", () => {
  it("shows the crest with empty alternative text when there is a file", () => {
    const el = only(render(<ClubCrest abbreviation="OLY" src="/images/clubs/oly.png" />).container);
    expect(el.tagName).toBe("IMG");
    expect(el).toHaveAttribute("src", "/images/clubs/oly.png");
    expect(el).toHaveAttribute("alt", "");
    expect(el.className).toBe("crest");
  });

  it("shows the first two letters of the shown abbreviation when there is no file", () => {
    const el = only(render(<ClubCrest abbreviation="OLY" src={null} />).container);
    expect(el.tagName).toBe("SPAN");
    expect(el.className).toBe("crest ph");
    expect(el).toHaveTextContent(/^OL$/);
    expect(el).toHaveAttribute("aria-hidden", "true");
  });

  it.each([
    ["sm", "crest sm", "crest ph sm"],
    ["md", "crest md", "crest ph md"],
    ["lg", "crest lg", "crest ph lg"],
  ] as const)("takes the mock-up size %s", (size, picture, placeholder) => {
    expect(only(render(<ClubCrest abbreviation="KBA" src="/x.png" size={size} />).container).className).toBe(picture);
    expect(only(render(<ClubCrest abbreviation="KBA" src={null} size={size} />).container).className).toBe(
      placeholder,
    );
  });

  it.each([
    ["OLY", "OL"],
    ["KBA", "KB"],
    ["RMB", "RM"],
  ])("club initials of %s are %s", (abbreviation, initials) => {
    expect(clubInitials(abbreviation)).toBe(initials);
  });
});

describe("photo and crest styles", () => {
  it.each([
    ".crest",
    ".crest.lg",
    ".crest.md",
    ".crest.sm",
    ".crest.ph",
    ".crest.ph.lg",
    ".crest.ph.md",
    ".crest.ph.sm",
    ".av",
    ".av.lg",
    ".av.sq",
    ".av.sm",
    ".av.ph",
  ])("ports the mock-up rule %s unchanged, but for the type scale", (selector) => {
    const mockup = rules(MOCKUP_CSS, selector);
    expect(mockup.length, `${selector} in the mock-up`).toBeGreaterThan(0);
    // Small text is never under 11px (the label size), and 800 is kept for display numbers.
    const scaled = mockup[0].replace(/font-size:(8\.5|10|10\.5|11)px/, "font-size:var(--fs-label)").replace("font-weight:800", "font-weight:700");
    expect(rules(SITE_CSS, selector)[0]).toBe(scaled);
  });

  it("puts every crest on the light tile, and the placeholder on the neutral one", () => {
    expect(rules(SITE_CSS, ".crest")[0]).toContain("background:var(--crest-tile)");
    expect(rules(SITE_CSS, ".crest.ph")[0]).toContain("background:var(--raise)");
  });

  it("keeps the crest tile light in dark mode and in light mode", () => {
    const tile = [...TOKENS_CSS.matchAll(/--crest-tile:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(tile.length).toBeGreaterThan(0);
    expect(new Set(tile)).toEqual(new Set(["#ffffff"]));
  });

  it("sets the photo placeholder initials at the 11px label size, phones included (the mock-up's 10.5px phone size is under the floor)", () => {
    const phone = SITE_CSS.slice(SITE_CSS.indexOf("@media (max-width:720px){"));
    expect(rules(SITE_CSS, ".av.ph")[0]).toContain("font-size:var(--fs-label)");
    expect(phone).not.toMatch(/\n  \.av\.ph\{/);
  });
});
