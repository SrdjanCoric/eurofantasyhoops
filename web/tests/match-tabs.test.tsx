import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { builtMatch, FINAL, matchProps, renderMatch } from "./match-helpers";

beforeEach(() => localStorage.clear());

const PANELS = ["tab-overview", "tab-h2h", "tab-compare", "tab-fantasy"];
const buttonsOf = (doc: ParentNode) =>
  [...doc.querySelectorAll(".seg.wide button")].map((b) => [b.textContent, b.getAttribute("aria-pressed"), b.getAttribute("aria-controls")]);

describe("the match page's tab bar", () => {
  it("has Overview, Head to head, Comparison and Fantasy before the game, Overview chosen and the rest hidden", () => {
    const doc = builtMatch();
    expect(buttonsOf(doc)).toEqual([
      ["Overview", "true", "tab-overview"],
      ["Head to head", "false", "tab-h2h"],
      ["Comparison", "false", "tab-compare"],
      ["Fantasy", "false", "tab-fantasy"],
    ]);
    expect(PANELS.map((id) => doc.getElementById(id)!.hasAttribute("hidden"))).toEqual([false, true, true, true]);
  });

  it("has no Fantasy button or panel once the game is final, and still has Comparison", () => {
    const doc = builtMatch(matchProps(FINAL));
    expect(buttonsOf(doc)).toEqual([
      ["Overview", "true", "tab-overview"],
      ["Head to head", "false", "tab-h2h"],
      ["Comparison", "false", "tab-compare"],
    ]);
    expect(doc.getElementById("tab-fantasy")).toBeNull();
    expect(doc.getElementById("tab-compare")!.querySelector('[data-fold-id="mt-basics"]')).not.toBeNull();
  });

  it("shows only the clicked tab's panel and marks its button pressed", () => {
    const { container } = renderMatch();
    const button = (label: string) => [...container.querySelectorAll(".seg.wide button")].find((b) => b.textContent === label)!;
    const shown = () => PANELS.filter((id) => !container.querySelector(`#${id}`)!.hasAttribute("hidden"));
    const pressed = () =>
      [...container.querySelectorAll(".seg.wide button")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);

    fireEvent.click(button("Head to head"));
    expect(shown()).toEqual(["tab-h2h"]);
    expect(pressed()).toEqual(["Head to head"]);

    fireEvent.click(button("Comparison"));
    expect(shown()).toEqual(["tab-compare"]);
    expect(pressed()).toEqual(["Comparison"]);

    fireEvent.click(button("Fantasy"));
    expect(shown()).toEqual(["tab-fantasy"]);
    expect(pressed()).toEqual(["Fantasy"]);

    fireEvent.click(button("Overview"));
    expect(shown()).toEqual(["tab-overview"]);
    expect(pressed()).toEqual(["Overview"]);
  });
});
