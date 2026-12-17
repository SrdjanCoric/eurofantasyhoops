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
      "Ousmane Diop | 5.2 cr · MIL | 1.54",
      "Tonye Jekiri | 9.7 cr · PAR | 1.50",
      "Andres Feliz | 10.0 cr · RMB | 1.50",
      "Kevarrius Hayes | 8.8 cr · PAR | 1.37",
      "Gabriele Procida | 5.2 cr · RMB | 1.35",
      "Scottie Wilbekin | 9.5 cr · BJK | 1.34",
      "Marius Grigonis | 8.0 cr · ZAL | 1.34",
      "Yam Madar | 10.6 cr · MTA | 1.33",
      "Collin Malcolm | 10.8 cr · EFS | 1.33",
      "Dejan Davidovac | 4.7 cr · CZV | 1.33",
      "Kenneth Faried | 10.5 cr · KBA | 1.32",
    ]);
    expect(rows()[0]).toHaveAttribute("href", "/player/aliou-diarra/");
    expect(rows()[0].querySelector("img.av")).toHaveAttribute("src", "/images/players/014108.png");
    expect(rows()[1].querySelector(".av.ph")).toHaveTextContent("OD");
  });

  it("follows the data's order rather than ranking anything itself", () => {
    const { rows } = renderCard(props((d) => (d.valueBoard.rows = d.valueBoard.rows.slice(0, 12).reverse())));
    expect(rows()[0].querySelector(".nm")).toHaveTextContent("Kenneth Faried");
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

describe("Show 10 more in the Value board", () => {
  const more = (card: HTMLElement) => card.querySelector<HTMLButtonElement>(".list > .list-more");

  it("is the last item of the scrolling list, tied to the card's title", () => {
    const { card } = renderCard();
    const box = card().querySelector(".list")!;
    expect(box.lastElementChild).toBe(more(card()));
    expect(more(card())).toHaveClass("morebtn");
    expect(more(card())).toHaveAttribute("type", "button");
    const title = card().querySelector(`[id="${more(card())!.getAttribute("aria-describedby")}"]`);
    expect(title).toHaveTextContent(/^Value board$/);
  });

  it("adds ten rows below on each press, moving focus to the first new row, then the rest, then says Top 50 shown", async () => {
    const user = userEvent.setup();
    const data = sampleData();
    const { card, rows } = renderCard();
    expect(rows()).toHaveLength(12);
    for (const [label, after] of [["Show 10 more", 22], ["Show 10 more", 32], ["Show 10 more", 42], ["Show 8 more", 50]] as const) {
      const before = rows().length;
      expect(more(card())).toHaveTextContent(new RegExp(`^${label}$`));
      await user.click(more(card())!);
      expect(rows()).toHaveLength(after);
      expect(rows()[before]).toHaveFocus();
    }
    const names = new Map(data.players.map((p) => [p.code, p.name]));
    expect(rows().map((r) => r.querySelector(".nm")!.textContent)).toEqual(data.valueBoard.rows.map((r) => names.get(r.player_code)));
    expect(more(card())).toBeNull();
    expect(card().querySelector(".list > .list-end")).toHaveTextContent(/^Top 50 shown$/);
  });

  it("says All N shown when every qualifying player is in the list", async () => {
    const user = userEvent.setup();
    const { card } = renderCard(
      props((d) => {
        d.valueBoard.rows = d.valueBoard.rows.slice(0, 15);
        d.valueBoard.rows_qualifying = 15;
      }),
    );
    expect(more(card())).toHaveTextContent(/^Show 3 more$/);
    await user.click(more(card())!);
    expect(card().querySelector(".list-end")).toHaveTextContent(/^All 15 shown$/);
  });

  it("never splits players level on rank between two presses", async () => {
    const user = userEvent.setup();
    const { card, rows } = renderCard(
      props((d) => {
        const r = d.valueBoard.rows;
        r[22].rank = r[21].rank;
        r[22].ratio = r[21].ratio;
      }),
    );
    // The 22nd and 23rd rows are level, so the first press shows both.
    expect(more(card())).toHaveTextContent(/^Show 11 more$/);
    await user.click(more(card())!);
    expect(rows()).toHaveLength(23);
    expect(more(card())).toHaveTextContent(/^Show 10 more$/);
    await user.click(more(card())!);
    expect(rows()).toHaveLength(33);
  });

  it("has no button and no end line when the list opens on all its rows", () => {
    const { card, rows } = renderCard(props((d) => (d.valueBoard.rows = d.valueBoard.rows.slice(0, 12))));
    expect(rows()).toHaveLength(12);
    expect(card().querySelector(".list-more, .list-end")).toBeNull();
  });

  it("starts the other list again at its first rows when Season / Last 5 is switched", async () => {
    const user = userEvent.setup();
    const { card, rows } = renderCard();
    await user.click(more(card())!);
    expect(rows()).toHaveLength(22);
    await user.click(within(card()).getByRole("button", { name: "Last 5" }));
    expect(rows()).toHaveLength(12);
    expect(more(card())).toHaveTextContent(/^Show 10 more$/);
    await user.click(within(card()).getByRole("button", { name: "Season" }));
    expect(rows()).toHaveLength(12);
  });
});

describe("the Value board card on a phone", () => {
  it("is a collapsible section that starts closed with the first three surnames and ratios as its summary", () => {
    const { card } = renderCard(props(), 390);
    expect(card()).toHaveAttribute("data-fold", "closed");
    expect(card()).toHaveClass("is-shut");
    expect(card().querySelector(".fold-body")).not.toBeVisible();
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^Diarra 1\.62 · Diop 1\.54 · Jekiri 1\.50$/);
  });

  it("names the rows there are when fewer than three are listed", () => {
    const { card } = renderCard(props((d) => (d.valueBoard.rows = d.valueBoard.rows.slice(0, 2))), 390);
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^Diarra 1\.62 · Diop 1\.54$/);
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

  it("opens on the first rows of value-board.json, which the export already ranked without the players out", () => {
    const card = doc.querySelector('[data-fold-id="dash-value"]')!;
    const sample = sampleData();
    expect(card.querySelectorAll(".list a.lr")).toHaveLength(sample.valueBoard.rows_first);
    expect(sample.valueBoard.rows.length).toBeGreaterThan(sample.valueBoard.rows_first);
    expect(card.querySelector(".list > .list-more")?.textContent).toBe("Show 10 more");
    expect(card.querySelector(".list a.lr .nm")?.textContent).toBe(sample.players.find((p) => p.code === sample.valueBoard.rows[0].player_code)!.name);
  });

  it("states who can be listed: the games minimum and that players out are left off", () => {
    const card = doc.querySelector('[data-fold-id="dash-value"]')!;
    expect(card.querySelector(".leaders-min")?.textContent).toBe("min 9 games · players out left off");
  });

  it("marks the card as a collapsible section that starts closed", () => {
    expect(html).toMatch(/<section[^>]*data-fold="closed"[^>]*data-fold-id="dash-value"/);
  });

  it("builds the summary line from the sample data", () => {
    expect(props().season.summary).toBe("Diarra 1.62 · Diop 1.54 · Jekiri 1.50");
  });
});

describe("the Season / Last 5 switch", () => {
  const LAST5 = [
    "Cory Joseph | 7.2 cr · OLY | 2.14",
    "Marius Grigonis | 8.0 cr · ZAL | 1.82",
    "Aliou Diarra | 12.9 cr · VIR | 1.77",
    "Evan Fournier | 10.4 cr · OLY | 1.73",
    "Jordan Loyd | 11.0 cr · EFS | 1.73",
    "Gabriele Procida | 5.2 cr · RMB | 1.70",
    "Bruno Fernando | 10.7 cr · EFS | 1.69",
    "Ousmane Diop | 5.2 cr · MIL | 1.69",
    "Matthew Strazel | 11.8 cr · EFS | 1.67",
    "Olek Balcerowski | 8.3 cr · BAR | 1.66",
    "Carlik Jones | 15.9 cr · PAR | 1.64",
    "Mouhamet Diouf | 8.8 cr · VIR | 1.62",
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
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^Joseph 2\.14 · Grigonis 1\.82 · Diarra 1\.77$/);
    expect(props().last5.summary).toBe("Joseph 2.14 · Grigonis 1.82 · Diarra 1.77");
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
