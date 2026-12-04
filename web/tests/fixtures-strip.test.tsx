import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import FixturesStrip from "@/components/FixturesStrip";
import { formatTipoff } from "@/lib/fixtures";
import { fakeMedia } from "./fold-helpers";
import { stripGames } from "./status-fixtures";

afterEach(() => vi.unstubAllGlobals());

/** The text a reader hears: placeholder initials are aria-hidden and left out. */
function text(el: Element) {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}

function strip(props: Partial<Parameters<typeof FixturesStrip>[0]> = {}) {
  fakeMedia({ width: 1280, reduce: true });
  const { container } = render(
    <FixturesStrip latestRound={14} nextRound={15} results={stripGames(3, true)} next={stripGames(4, false)} {...props} />,
  );
  const button = (name: string) => within(container).getByRole("button", { name });
  const box = () => container.querySelector(".fxstrip") as HTMLElement;
  const items = () => [...box().querySelectorAll<HTMLAnchorElement>("a.fx")];
  const chip = () => container.querySelector(".rowbar > span.btn.sm") as HTMLElement;
  return { container, button, box, items, chip };
}

describe("the fixtures strip", () => {
  it("opens on Next round, with the round chip and the preview link", () => {
    const { container, button, items, chip } = strip();
    expect(within(container).getByRole("group", { name: "Fixtures" })).toBeInTheDocument();
    expect(button("Next round")).toHaveAttribute("aria-pressed", "true");
    expect(button("Results")).toHaveAttribute("aria-pressed", "false");
    expect(text(chip())).toBe("R15");
    expect(items()).toHaveLength(4);
    const preview = within(container).getByRole("link", { name: /Round preview|Preview/ });
    expect(preview).toHaveAttribute("href", "/round-preview/");
    expect(preview.querySelector(".only-desk")).toHaveTextContent(/^Round preview$/);
    expect(preview.querySelector(".only-phone")).toHaveTextContent(/^Preview$/);
    expect(preview).toHaveTextContent(/→$/);
  });

  it("shows each game as home crest, home abbreviation, tip-off, away abbreviation, away crest, linked to its match", () => {
    const { items } = strip();
    const first = items()[0];
    expect(first).toHaveAttribute("href", "/match/E2026-141/");
    expect(text(first)).toBe(`H0A${formatTipoff("2026-12-10T17:30:00Z")}A0B`);
    expect(first.querySelector(".t")).not.toHaveClass("sc");
    const crests = first.querySelectorAll(".crest");
    expect(crests).toHaveLength(2);
    expect(crests[0]).toHaveAttribute("src", "/images/clubs/MAD.png");
    expect(crests[1]).toHaveTextContent(/^A0$/);
    expect(items().map((a) => a.getAttribute("href"))).toEqual([141, 142, 143, 144].map((c) => `/match/E2026-${c}/`));
  });

  it("switches to the latest round's results and back, with the chip following", async () => {
    const { button, items, chip } = strip();
    const user = userEvent.setup();

    await user.click(button("Results"));
    expect(button("Results")).toHaveAttribute("aria-pressed", "true");
    expect(button("Next round")).toHaveAttribute("aria-pressed", "false");
    expect(text(chip())).toBe("R14");
    expect(items()).toHaveLength(3);
    expect(text(items()[0])).toBe("H0A70–80A0B");
    expect(items()[0].querySelector(".t")).toHaveClass("sc");

    await user.click(button("Next round"));
    expect(text(chip())).toBe("R15");
    expect(items()).toHaveLength(4);
  });

  it("shows the tip-off time for a game of the latest round not yet played", async () => {
    const results = stripGames(2, true);
    results[1] = { ...results[1], score: null };
    const { button, items } = strip({ results });
    await userEvent.setup().click(button("Results"));
    expect(text(items()[1])).toBe(`H1A${formatTipoff(results[1].date as string)}A1B`);
    expect(items()[1].querySelector(".t")).not.toHaveClass("sc");
  });

  it("shows TBC for a game with no known tip-off", () => {
    const next = stripGames(1, false).map((g) => ({ ...g, date: null }));
    expect(text(strip({ next }).items()[0])).toBe("H0ATBCA0B");
  });

  it("starts the list from the beginning when the switch changes side", async () => {
    const { button, box } = strip();
    const user = userEvent.setup();
    const firstRow = box().querySelector(".marq");
    box().scrollLeft = 300;
    await user.click(button("Results"));
    expect(box().scrollLeft).toBe(0);
    await user.click(button("Next round"));
    // A new scrolling row, so its loop starts again from the first game.
    expect(box().querySelector(".marq")).not.toBe(firstRow);
    expect(box().querySelector(".marq")).toBeInTheDocument();
  });

  it("says 'No results yet' with – on the chip when there is no latest round", async () => {
    const { button, box, chip } = strip({ latestRound: null, results: [] });
    await userEvent.setup().click(button("Results"));
    expect(text(box())).toBe("No results yet");
    expect(text(chip())).toBe("–");
  });

  it("says 'No games scheduled' with – on the chip when there is no next round", () => {
    const { box, chip } = strip({ nextRound: null, next: [] });
    expect(text(box())).toBe("No games scheduled");
    expect(text(chip())).toBe("–");
  });

  it("writes only the Next round list into the built page", () => {
    const html = renderToStaticMarkup(
      <FixturesStrip latestRound={14} nextRound={15} results={stripGames(3, true)} next={stripGames(4, false)} />,
    );
    expect(html).toContain("/match/E2026-144/");
    expect(html).not.toContain("70–80");
    expect(html).toContain('aria-pressed="true">Next round');
  });
});
