import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderPage as renderInjuries } from "./injuries-helpers";
import { noRound, props as previewProps, renderPage as renderPreview } from "./round-preview-helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

const lines = (container: ParentNode) => [...container.querySelectorAll<HTMLElement>(".support-line")];

function expectOneLine(container: ParentNode) {
  const found = lines(container);
  expect(found).toHaveLength(1);
  const [line] = found;
  expect(line.tagName).toBe("P");
  expect(line).toHaveTextContent(/^Did this help your team\? Support the site\.$/);
  const links = line.querySelectorAll("a");
  expect(links).toHaveLength(1);
  expect(links[0]).toHaveTextContent(/^Support the site$/);
  expect(links[0]).toHaveAttribute("href", "https://eurofantasyhoops.com/kofi");
  expect(links[0]).toHaveAttribute("target", "_blank");
  expect(links[0]).toHaveAttribute("rel", "noopener");
  expect(line.querySelector("svg")).toBeNull();
  return line;
}

describe("the 'Did this help your team?' line", () => {
  it("sits once on the injuries page, after the latest changes and right above 'What each status means'", () => {
    const { container } = renderInjuries();
    const line = expectOneLine(container);
    expect(line.nextElementSibling).toHaveAttribute("data-fold-id", "inj-statuses");
  });

  it("sits once on the round preview, right above 'Absences'", () => {
    const { container } = renderPreview();
    const line = expectOneLine(container);
    expect(line.nextElementSibling).toHaveAttribute("data-fold-id", "pv-absences");
  });

  it("is left out when there is no round to preview", () => {
    const { container } = renderPreview(previewProps(noRound));
    expect(lines(container)).toEqual([]);
  });

  it("is a plain muted line, not a card", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    const rule = css.match(/(?:^|\n)\.support-line\{([^}]*)\}/)![1];
    expect(rule).toContain("color:var(--faint)");
    expect(rule).not.toMatch(/background|box-shadow|border/);
  });
});
