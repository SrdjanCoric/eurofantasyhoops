import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ModeToggle from "@/components/ModeToggle";
import { MODE_INIT_SCRIPT, MODE_KEY } from "@/lib/theme";

const MOCKUP_CSS = readFileSync(path.resolve("..", "design", "mockup", "site.css"), "utf8");
const TOKENS_CSS = readFileSync(path.resolve("app", "tokens.css"), "utf8");

function tokens(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(`${selector}{`);
  expect(start, `${selector} block`).toBeGreaterThanOrEqual(0);
  const body = css.slice(start + selector.length + 1, css.indexOf("}", start));
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
  );
}

const html = document.documentElement;
const runInitScript = () => new Function(MODE_INIT_SCRIPT)();

function breakStorage() {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("storage blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("storage blocked");
  });
}

beforeEach(() => {
  html.removeAttribute("data-mode");
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

describe("design tokens", () => {
  it("carries over every dark token from the mock-up with the same name and value, but for the design review's changes", () => {
    const dark = tokens(MOCKUP_CSS, ":root");
    expect(Object.keys(dark).length).toBeGreaterThan(50);
    // The design review lifted the light grey to 5.5:1 on a card, put the header tiles on dark glass
    // (the club crest keeps the light glass) and shaded the top of the player card.
    const review = { "--faint": "#949aa5", "--hero-tile": "#00000038", "--hero-crest": "#ffffff24", "--pcard-shade": "#00000073" };
    expect(tokens(TOKENS_CSS, ":root")).toEqual({ ...dark, ...review });
  });

  it("carries over every light token from the mock-up with the same name and value", () => {
    const light = tokens(MOCKUP_CSS, 'html[data-mode="light"]');
    expect(tokens(TOKENS_CSS, 'html[data-mode="light"]')).toEqual(light);
  });

  it("sets Rubik as the font", () => {
    expect(tokens(TOKENS_CSS, ":root")["--font"]).toMatch(/^"Rubik",/);
  });

  it("uses no literal colour outside the token file", () => {
    const files = [
      ...readdirSync("app").map((f) => path.join("app", f)),
      ...readdirSync("components").map((f) => path.join("components", f)),
    ].filter((f) => /\.(css|tsx?)$/.test(f) && !f.endsWith("tokens.css"));
    expect(files.length).toBeGreaterThan(3);
    for (const file of files) {
      const text = readFileSync(file, "utf8").replace(/<svg[\s\S]*?<\/svg>/g, "");
      expect(text, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/);
    }
  });
});

describe("the bundled font", () => {
  const fonts = readFileSync(path.resolve("app", "fonts.css"), "utf8");
  const faces = [...fonts.matchAll(/@font-face\s*{([^}]*)}/g)].map(([, body]) => body);

  it("ships Rubik 400 to 800, normal style, Latin and Latin Extended, from the installed package", () => {
    const seen = faces.map((face) => {
      expect(face).toContain("font-family:\"Rubik\"");
      expect(face).toContain("font-style:normal");
      expect(face).toMatch(/unicode-range:/);
      const [, file] = face.match(/url\("([^"]+)"\)/)!;
      expect(file).toMatch(/^\.\.\/node_modules\/@fontsource\/rubik\/files\/rubik-latin(-ext)?-\d00-normal\.woff2$/);
      expect(readFileSync(path.resolve("app", file)).length).toBeGreaterThan(1000);
      return file.match(/rubik-(latin(?:-ext)?)-(\d00)/)!.slice(1).join(" ");
    });
    expect(seen.sort()).toEqual(
      ["400", "500", "600", "700", "800"].flatMap((w) => [`latin ${w}`, `latin-ext ${w}`]).sort(),
    );
  });

  it("asks no third-party font host for anything", () => {
    expect(fonts).not.toMatch(/https?:/);
  });
});

describe("light and dark", () => {
  it("is dark until the visitor chooses", () => {
    runInitScript();
    expect(html).not.toHaveAttribute("data-mode");
    render(<ModeToggle />);
    expect(screen.getByRole("button", { name: "Switch between light and dark" })).toBeInTheDocument();
  });

  it("switches between dark and light and remembers the choice under efh-mode", () => {
    expect(MODE_KEY).toBe("efh-mode");
    render(<ModeToggle />);
    const button = screen.getByRole("button", { name: "Switch between light and dark" });
    fireEvent.click(button);
    expect(html).toHaveAttribute("data-mode", "light");
    expect(localStorage.getItem("efh-mode")).toBe("light");
    fireEvent.click(button);
    expect(html).toHaveAttribute("data-mode", "dark");
    expect(localStorage.getItem("efh-mode")).toBe("dark");
  });

  it("applies the remembered choice before the page is drawn", () => {
    localStorage.setItem("efh-mode", "light");
    runInitScript();
    expect(html).toHaveAttribute("data-mode", "light");
    localStorage.setItem("efh-mode", "dark");
    runInitScript();
    expect(html).toHaveAttribute("data-mode", "dark");
  });

  it("ignores a stored value that is neither light nor dark", () => {
    localStorage.setItem("efh-mode", "purple");
    runInitScript();
    expect(html).not.toHaveAttribute("data-mode");
  });

  it("still switches for the current page when browser storage is not available", () => {
    breakStorage();
    expect(runInitScript).not.toThrow();
    render(<ModeToggle />);
    fireEvent.click(screen.getByRole("button", { name: "Switch between light and dark" }));
    expect(html).toHaveAttribute("data-mode", "light");
  });
});
