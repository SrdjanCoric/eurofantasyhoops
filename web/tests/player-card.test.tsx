import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerCard from "@/components/PlayerCard";
import { playerHeaderProps, readPlayerFile } from "@/lib/player-page";
import { fakeMedia } from "./fold-helpers";
import { SAMPLE, sampleData } from "./standings-helpers";

afterEach(() => vi.unstubAllGlobals());

const image = (file: string | null) => (file === null ? null : `/${file}`);

function renderCard(slug = "moses-wright", { reduce = false } = {}) {
  fakeMedia({ width: 1280, reduce });
  const data = sampleData((d) => {
    d.clubs.find((c) => c.code === "MIL")!.crest_file = "images/clubs/mil.png";
    d.players.find((p) => p.slug === "moses-wright")!.photo_file = "images/players/012878.png";
  });
  const { card } = playerHeaderProps(data, readPlayerFile(slug, SAMPLE), image);
  const view = render(<PlayerCard {...card} />);
  const button = screen.getByRole("button");
  const q = (sel: string) => button.querySelector(sel) as HTMLElement;
  return { ...view, button, q, tilt: () => q(".pc-tilt") };
}

describe("the back of the card of a player who has left his club", () => {
  it("puts the same 'left' mark after the club's name, and none on a current player's card", () => {
    // Justin Anderson's Dubai registration ended on 3 December 2026 (players.json `left_club_on`).
    const anderson = renderCard("justin-anderson");
    expect(anderson.q(".pb-c").textContent).toBe("Dubai Basketball left · United States of America");
    expect(anderson.q(".pb-c .left-club").textContent).toBe("left");
    anderson.unmount();
    const wright = renderCard();
    expect(wright.q(".pb-c").textContent).toBe("Armani Olimpia Milan · United States of America");
    expect(wright.q(".pb-c .left-club")).toBeNull();
    wright.unmount();
  });
});

const texts = (els: NodeListOf<Element>) => [...els].map((el) => el.textContent);

describe("the trading card", () => {
  it("is a 146 by 204 button showing the front, labelled to turn to the back", () => {
    const { button } = renderCard();
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveClass("pcard", "flip");
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).toHaveAccessibleName("Player card for Moses Wright. Turn to the back.");
  });

  it("turns on click, and a second click turns it back", () => {
    const { button } = renderCard();
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveAccessibleName("Player card for Moses Wright. Turn to the front.");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(button).toHaveAccessibleName("Player card for Moses Wright. Turn to the back.");
  });

  it("turns with Enter and with Space", async () => {
    const user = userEvent.setup();
    const { button } = renderCard();
    button.focus();
    await user.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-pressed", "true");
    await user.keyboard(" ");
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("shows on the front the jersey, position, crest, photo, first names, surname and PIR, PTS, REB", () => {
    const { q } = renderCard();
    const front = q(".pc-front");
    expect(front.querySelector(".no")).toHaveTextContent(/^5$/);
    expect(front.querySelector(".ps")).toHaveTextContent(/^C$/);
    expect(front.querySelector(".cr img.crest")).toHaveAttribute("src", "/images/clubs/mil.png");
    expect(front.querySelector(".pc-photo img.av")).toHaveAttribute("src", "/images/players/012878.png");
    expect(front.querySelector(".fn")).toHaveTextContent(/^Moses$/);
    expect(front.querySelector(".ln2")).toHaveTextContent(/^Wright$/);
    const stats = [...front.querySelectorAll(".st b")].map((b) => [b.querySelector("small")!.textContent, b.firstChild!.textContent]);
    expect(stats).toEqual([
      ["PIR", "17.1"],
      ["PTS", "13.7"],
      ["REB", "5.9"],
    ]);
  });

  it("shows initials when there is no photo", () => {
    const { q } = renderCard("klemen-prepelic");
    expect(q(".pc-front .pc-photo .av.ph")).toHaveTextContent("KP");
  });

  it("shows on the back the season, name, club and country line, and six tiles in order, with no photo or crest", () => {
    const { q } = renderCard();
    const back = q(".pc-back");
    expect(texts(back.querySelectorAll(":scope > span:not(.pb-g)"))).toEqual([
      "Season 2026-27",
      "Moses Wright",
      "Armani Olimpia Milan · United States of America",
    ]);
    const tiles = [...back.querySelectorAll(".pb-g > span")].map((t) => [t.querySelector("small")!.textContent, t.querySelector("b")!.textContent]);
    expect(tiles).toEqual([
      ["PIR", "17.1"],
      ["PTS", "13.7"],
      ["REB", "5.9"],
      ["AST", "1.0"],
      ["MIN", "23.6"],
      ["GP", "15"],
    ]);
    expect(back.querySelector("img, .av, .crest")).toBeNull();
  });

  it("shows dashes on the back for a player with no games, and GP 0", () => {
    const { q } = renderCard("klemen-prepelic");
    const tiles = [...q(".pc-back").querySelectorAll(".pb-g b")].map((b) => b.textContent);
    expect(tiles).toEqual(["—", "—", "—", "—", "—", "0"]);
  });
});

describe("the hover tilt", () => {
  function hover(button: HTMLElement) {
    button.getBoundingClientRect = () => ({ left: 100, top: 200, width: 146, height: 204, right: 246, bottom: 404, x: 100, y: 200, toJSON: () => ({}) });
    // The pointer at the card's right edge and top edge: the largest tilt.
    fireEvent.pointerMove(button, { clientX: 246, clientY: 200 });
  }

  it("tilts toward the pointer by at most 7 degrees across and 6 up and down, grows 2.5%, and resets on leave", () => {
    const { button, tilt } = renderCard();
    hover(button);
    expect(tilt().style.getPropertyValue("--ty")).toBe("7.0deg");
    expect(tilt().style.getPropertyValue("--tx")).toBe("6.0deg");
    expect(tilt().style.getPropertyValue("--sc")).toBe("1.025");
    fireEvent.pointerLeave(button);
    expect(tilt().style.getPropertyValue("--ty")).toBe("");
    expect(tilt().style.getPropertyValue("--tx")).toBe("");
    expect(tilt().style.getPropertyValue("--sc")).toBe("");
  });

  it("does not tilt or grow under reduced motion, and still turns", () => {
    const { button, tilt } = renderCard("moses-wright", { reduce: true });
    hover(button);
    expect(tilt().getAttribute("style")).toBeNull();
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("turns in 0.62 s on the mock-up's curve, and with no animation under reduced motion", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");
    expect(css).toContain(".pcard.flip.pc-turn{transition:transform.62scubic-bezier(.45,0,.1,1)}");
    expect(css).toContain('.pcard.flip[aria-pressed="true"].pc-turn{transform:rotateY(180deg)}');
    expect(css).toMatch(/@media\(prefers-reduced-motion:reduce\)\{[^@]*\.pcard\.flip\.pc-tilt,\.pcard\.flip\.pc-turn\{transition:none\}/);
  });
});
