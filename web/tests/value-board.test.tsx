import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import FoldPage from "@/components/FoldPage";
import ValueBoard from "@/components/ValueBoard";
import ValueBoardCard from "@/components/ValueBoardCard";
import type { SiteData } from "@/lib/site-data";
import { valueBoardProps, type ValueBoardProps } from "@/lib/value-board";
import { fakeMedia } from "./fold-helpers";
import { sampleData } from "./standings-helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

/**
 * The card's props from the sample data with nobody Out, so every value-board.json row shows (the
 * board leaves Out players off; tests/ui-fixes.test.tsx covers that); a player's photo_file is
 * served at "/<file>".
 */
function props(edit?: (data: SiteData) => void): ValueBoardProps {
  return valueBoardProps(
    sampleData((d) => {
      d.injuries.entries = d.injuries.entries.filter((e) => e.status !== "out");
      edit?.(d);
    }),
    (file) => (file === null ? null : `/${file}`),
  );
}

const nobodyEligible = (d: SiteData) => {
  d.valueBoard.rows = [];
  d.valueBoard.last5_rows = [];
};

function renderCard(p: ValueBoardProps = props(), width = 1280) {
  fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="dashboard">
      <ValueBoardCard {...p} />
    </FoldPage>,
  );
  const card = () => view.container.querySelector('[data-fold-id="dash-value"]') as HTMLElement;
  const rows = () => [...card().querySelectorAll<HTMLAnchorElement>(".list a.lr")];
  return { ...view, card, rows };
}

const rowText = (a: HTMLElement) => [".nm", ".mt", ".valnum"].map((sel) => a.querySelector(sel)?.textContent).join(" | ");

describe("the Value board card", () => {
  it("is headed Value board, fantasy points per credit, with the label best ratio", () => {
    const { card } = renderCard();
    const heading = within(card()).getByRole("heading", { level: 2 });
    expect(heading).toHaveTextContent(/^Value board fantasy points per credit$/);
    expect(heading.querySelector(".r")).toHaveTextContent(/^fantasy points per credit$/);
    expect(card().querySelector(".cs")).toHaveTextContent(/^best ratio$/);
  });

  it("shows the twelve rows in the data's order: photo, name, credits and club, then the ratio, each linked to his page", () => {
    const { rows } = renderCard(props((d) => (d.players.find((p) => p.code === "014108")!.photo_file = "images/players/014108.png")));
    expect(rows().map(rowText)).toEqual([
      "Aliou Diarra | 12.9 cr · VIR | 1.62",
      "Theo Maledon | 13.8 cr · RMB | 1.60",
      "Ousmane Diop | 5.2 cr · MIL | 1.54",
      "Andres Feliz | 10.0 cr · RMB | 1.50",
      "Tonye Jekiri | 9.7 cr · PAR | 1.50",
      "Lamar Stevens | 8.5 cr · PAR | 1.41",
      "Mikael Jantunen | 5.7 cr · RMB | 1.39",
      "Alberto Abalde | 5.9 cr · RMB | 1.38",
      "Kevarrius Hayes | 8.8 cr · PAR | 1.37",
      "Gabriele Procida | 5.2 cr · RMB | 1.35",
      "Scottie Wilbekin | 9.5 cr · BJK | 1.34",
      "Marius Grigonis | 8.0 cr · ZAL | 1.34",
    ]);
    expect(rows()[0]).toHaveAttribute("href", "/player/aliou-diarra/");
    expect(rows()[0].querySelector("img.av")).toHaveAttribute("src", "/images/players/014108.png");
    expect(rows()[1].querySelector(".av.ph")).toHaveTextContent("TM");
  });

  it("follows the data's order rather than ranking anything itself", () => {
    const { rows } = renderCard(props((d) => d.valueBoard.rows.reverse()));
    expect(rows()[0].querySelector(".nm")).toHaveTextContent("Marius Grigonis");
    expect(rows()[11].querySelector(".nm")).toHaveTextContent("Aliou Diarra");
  });

  it("writes whole credits with one decimal and the ratio with two", () => {
    const { rows } = renderCard(
      props((d) => {
        d.valueBoard.rows[0].credits = 12;
        d.valueBoard.rows[0].ratio = 1.6;
      }),
    );
    expect(rows()[0].querySelector(".mt")).toHaveTextContent(/^12\.0 cr · VIR$/);
    expect(rows()[0].querySelector(".valnum")).toHaveTextContent(/^1\.60$/);
  });

  it("lists fewer rows when fewer players are eligible", () => {
    const { rows } = renderCard(props((d) => (d.valueBoard.rows = d.valueBoard.rows.slice(0, 2))));
    expect(rows()).toHaveLength(2);
  });

  it("scrolls the list inside the card", () => {
    const { card } = renderCard();
    expect(card().querySelector(".list")).toHaveClass("scroll", "value-list");
  });

  it("says No player qualifies. in place of the rows", () => {
    const { card, rows } = renderCard(props(nobodyEligible));
    expect(rows()).toHaveLength(0);
    expect(card().querySelector(".list")).toBeNull();
    expect(card().querySelector(".empty-line")).toHaveTextContent(/^No player qualifies\.$/);
  });

  it("refuses a row for a player who is not in players.json", () => {
    expect(() => props((d) => (d.valueBoard.rows[0].player_code = "999999"))).toThrow(/999999/);
  });
});

describe("the Value board card on a phone", () => {
  it("is a collapsible section that starts closed with the first three surnames and ratios as its summary", () => {
    const { card } = renderCard(props(), 390);
    expect(card()).toHaveAttribute("data-fold", "closed");
    expect(card()).toHaveClass("is-shut");
    expect(card().querySelector(".fold-body")).not.toBeVisible();
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^Diarra 1\.62 · Maledon 1\.60 · Diop 1\.54$/);
  });

  it("names the rows there are when fewer than three are listed", () => {
    const { card } = renderCard(props((d) => (d.valueBoard.rows = d.valueBoard.rows.slice(0, 2))), 390);
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^Diarra 1\.62 · Maledon 1\.60$/);
  });

  it("says No player qualifies. in the summary when nobody is listed", () => {
    const { card } = renderCard(props(nobodyEligible), 390);
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^No player qualifies\.$/);
  });

  it("opens when its title is pressed and remembers the choice", async () => {
    const user = userEvent.setup();
    const { card } = renderCard(props(), 390);
    await user.click(within(card()).getByRole("button", { name: /Value board/ }));
    expect(card()).not.toHaveClass("is-shut");
    expect(localStorage.getItem("efh-fold:dashboard:dash-value")).toBe("1");
  });
});

describe("the Value board card in the built page", () => {
  const html = renderToStaticMarkup(
    <FoldPage kind="dashboard">
      <ValueBoard />
    </FoldPage>,
  );
  const doc = new DOMParser().parseFromString(html, "text/html");

  it("contains the rows of value-board.json whose player is not Out", () => {
    const card = doc.querySelector('[data-fold-id="dash-value"]')!;
    const sample = sampleData();
    const out = new Set(sample.injuries.entries.filter((e) => e.status === "out").map((e) => e.player_code));
    const kept = sample.valueBoard.rows.filter((r) => !out.has(r.player_code));
    expect(kept.length).toBeLessThan(sample.valueBoard.rows.length);
    expect(card.querySelectorAll(".list a.lr")).toHaveLength(kept.length);
    expect(card.querySelector(".list a.lr .nm")?.textContent).toBe(sample.players.find((p) => p.code === kept[0].player_code)!.name);
  });

  it("marks the card as a collapsible section that starts closed", () => {
    expect(html).toMatch(/<section[^>]*data-fold="closed"[^>]*data-fold-id="dash-value"/);
  });

  it("builds the summary line from the sample data", () => {
    expect(props().season.summary).toBe("Diarra 1.62 · Maledon 1.60 · Diop 1.54");
  });
});

describe("the Season / Last 5 switch", () => {
  const LAST5 = [
    "Cory Joseph | 7.2 cr · OLY | 2.14",
    "Wenyen Gabriel | 8.0 cr · BJK | 1.85",
    "Marius Grigonis | 8.0 cr · ZAL | 1.82",
    "Theo Maledon | 13.8 cr · RMB | 1.81",
    "Aliou Diarra | 12.9 cr · VIR | 1.77",
    "Jordan Loyd | 11.0 cr · EFS | 1.73",
    "Evan Fournier | 10.4 cr · OLY | 1.73",
    "Gabriele Procida | 5.2 cr · RMB | 1.70",
    "Bruno Fernando | 10.7 cr · EFS | 1.69",
    "Ousmane Diop | 5.2 cr · MIL | 1.69",
    "Matthew Strazel | 11.8 cr · EFS | 1.67",
    "Olek Balcerowski | 8.3 cr · BAR | 1.66",
  ];
  const button = (card: HTMLElement, name: string) => within(card).getByRole("button", { name });

  it("has two buttons, Season and Last 5, and starts on Season", () => {
    const { card, rows } = renderCard();
    const group = within(card()).getByRole("group", { name: "Value board games" });
    expect(group).toHaveClass("seg");
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["Season", "Last 5"]);
    expect(button(card(), "Season")).toHaveAttribute("aria-pressed", "true");
    expect(button(card(), "Last 5")).toHaveAttribute("aria-pressed", "false");
    expect(rows().map(rowText)[0]).toBe("Aliou Diarra | 12.9 cr · VIR | 1.62");
  });

  it("shows the Last 5 list in the data's order and goes back to the Season list", async () => {
    const user = userEvent.setup();
    const { card, rows } = renderCard();
    await user.click(button(card(), "Last 5"));
    expect(button(card(), "Last 5")).toHaveAttribute("aria-pressed", "true");
    expect(button(card(), "Season")).toHaveAttribute("aria-pressed", "false");
    expect(rows().map(rowText)).toEqual(LAST5);
    expect(rows()[0]).toHaveAttribute("href", "/player/cory-joseph/");
    await user.click(button(card(), "Season"));
    expect(rows().map(rowText)[0]).toBe("Aliou Diarra | 12.9 cr · VIR | 1.62");
    expect(rows()).toHaveLength(12);
  });

  it("makes the phone summary follow the switch", async () => {
    const user = userEvent.setup();
    const { card } = renderCard(props(), 390);
    await user.click(within(card()).getByRole("button", { name: /Value board/ }));
    await user.click(button(card(), "Last 5"));
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^Joseph 2\.14 · Gabriel 1\.85 · Grigonis 1\.82$/);
    expect(props().last5.summary).toBe("Joseph 2.14 · Gabriel 1.85 · Grigonis 1.82");
  });

  it("leaves Out players off the Last 5 list as well, showing fewer rows", async () => {
    const user = userEvent.setup();
    const data = sampleData();
    const out = new Set(data.injuries.entries.filter((e) => e.status === "out").map((e) => e.player_code));
    const kept = data.valueBoard.last5_rows.filter((r) => !out.has(r.player_code));
    expect(kept.length).toBeLessThan(data.valueBoard.last5_rows.length);
    const { card, rows } = renderCard(valueBoardProps(data, () => null));
    await user.click(button(card(), "Last 5"));
    expect(rows().map((a) => a.querySelector(".nm")!.textContent)).toEqual(
      LAST5.map((l) => l.split(" | ")[0]).filter((n) => !["Wenyen Gabriel", "Theo Maledon"].includes(n)),
    );
    expect(rows()).toHaveLength(kept.length);
  });

  it("says No player qualifies. for an empty Last 5 list while the Season list keeps its rows", async () => {
    const user = userEvent.setup();
    const { card, rows } = renderCard(props((d) => (d.valueBoard.last5_rows = [])), 390);
    await user.click(within(card()).getByRole("button", { name: /Value board/ }));
    await user.click(button(card(), "Last 5"));
    expect(rows()).toHaveLength(0);
    expect(card().querySelector(".empty-line")).toHaveTextContent(/^No player qualifies\.$/);
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^No player qualifies\.$/);
    await user.click(button(card(), "Season"));
    expect(rows()).toHaveLength(12);
  });

  it("says No player qualifies. when every listed player is Out", async () => {
    const user = userEvent.setup();
    const data = sampleData((d) => {
      d.valueBoard.last5_rows = d.valueBoard.last5_rows.filter((r) => d.injuries.entries.some((e) => e.player_code === r.player_code && e.status === "out"));
    });
    expect(data.valueBoard.last5_rows.length).toBeGreaterThan(0);
    const { card, rows } = renderCard(valueBoardProps(data, () => null));
    await user.click(button(card(), "Last 5"));
    expect(rows()).toHaveLength(0);
    expect(card()).toHaveTextContent("No player qualifies.");
  });

  it("does not save the choice: every visit starts on Season", async () => {
    const user = userEvent.setup();
    const first = renderCard();
    await user.click(button(first.card(), "Last 5"));
    const stored = Object.keys(localStorage);
    expect(stored.filter((k) => !k.startsWith("efh-fold:"))).toEqual([]);
    first.unmount();
    const again = renderCard();
    expect(button(again.card(), "Season")).toHaveAttribute("aria-pressed", "true");
    expect(again.rows().map(rowText)[0]).toBe("Aliou Diarra | 12.9 cr · VIR | 1.62");
  });

  it("is in the built page on Season", () => {
    const html = renderToStaticMarkup(
      <FoldPage kind="dashboard">
        <ValueBoard />
      </FoldPage>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const card = doc.querySelector('[data-fold-id="dash-value"]')!;
    const pressed = [...card.querySelectorAll('[role="group"] button')].map((b) => [b.textContent, b.getAttribute("aria-pressed")]);
    expect(pressed).toEqual([
      ["Season", "true"],
      ["Last 5", "false"],
    ]);
  });
});
