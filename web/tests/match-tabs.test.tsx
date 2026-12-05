import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { builtMatch, FINAL, matchProps, renderMatch } from "./match-helpers";

beforeEach(() => localStorage.clear());

const PANELS = ["tab-overview", "tab-h2h"];

describe("the match page's tab bar", () => {
  it("has Overview then Head to head, Overview chosen and the other panel hidden in the built page", () => {
    for (const doc of [builtMatch(), builtMatch(matchProps(FINAL))]) {
      const buttons = [...doc.querySelectorAll(".seg.wide button")];
      expect(buttons.map((b) => [b.textContent, b.getAttribute("aria-pressed"), b.getAttribute("aria-controls")])).toEqual([
        ["Overview", "true", "tab-overview"],
        ["Head to head", "false", "tab-h2h"],
      ]);
      expect(PANELS.map((id) => doc.getElementById(id)!.hasAttribute("hidden"))).toEqual([false, true]);
    }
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

    fireEvent.click(button("Overview"));
    expect(shown()).toEqual(["tab-overview"]);
    expect(pressed()).toEqual(["Overview"]);
  });
});
