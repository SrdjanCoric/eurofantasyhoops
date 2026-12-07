import { within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import FoldPage from "@/components/FoldPage";
import Standings from "@/components/Standings";
import { beforeTheSeason, renderCard, sampleData, sampleProps, text } from "./standings-helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const names = () => new Map(sampleData().clubs.map((c) => [c.code, c.short_name]));

describe("the standings card's Table tab", () => {
  it("opens on the season table, headed Standings season, with every club in the data's order", () => {
    const { heading, rows, button } = renderCard();
    const data = sampleData();
    expect(heading()).toBe("Standings season");
    expect(button("Table")).toHaveAttribute("aria-pressed", "true");
    expect(button("Schedule")).toHaveAttribute("aria-pressed", "false");
    expect(rows()).toHaveLength(20);
    expect(rows().map((r) => text(r.cells[0]))).toEqual(data.standings.tables.all.map((r) => names().get(r.club)));
  });

  it("shows a dash for a win or loss count the build's accuracy checks hid", () => {
    const { rows } = renderCard(sampleProps((d) => Object.assign(d.standings.tables.all[0], { wins: null, losses: null })));
    expect([...rows()[0].cells].slice(1, 3).map((c) => c.textContent)).toEqual(["–", "–"]);
  });

  it("shows crest and short name linked to the club page, then W, L, % and the form squares", () => {
    const { rows, tablePanel } = renderCard(sampleProps((d) => (d.clubs.find((c) => c.code === "OLY")!.crest_file = "images/clubs/OLY.png")));
    expect([...tablePanel().querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["Team", "W", "L", "%", "Form"]);
    const first = rows()[0];
    const link = first.cells[0].querySelector("a")!;
    expect(link).toHaveAttribute("href", "/club/oly/");
    expect(link.querySelector(".tn")).toHaveTextContent(/^Olympiacos$/);
    expect(link.querySelector("img.crest")).toHaveAttribute("src", "/images/clubs/OLY.png");
    expect([...first.cells].slice(1, 4).map((c) => c.textContent)).toEqual(["11", "3", ".786"]);
    const squares = [...first.cells[4].querySelectorAll(".form i")];
    expect(squares.map((i) => [i.className, i.textContent])).toEqual([
      ["l", "L"], ["w", "W"], ["w", "W"], ["w", "W"], ["w", "W"],
    ]);
    expect(rows()[19].cells[0].querySelector(".crest.ph")).not.toBeNull();
    expect(rows()[19].cells[0].querySelector("a")).toHaveAttribute("href", "/club/bas/");
  });

  it("marks places 1 to 6 for the playoffs and 7 to 10 for the play-in", () => {
    const { rows } = renderCard();
    expect(rows().map((r) => r.className)).toEqual([
      ...Array(6).fill("z1"), ...Array(4).fill("z2"), ...Array(10).fill(""),
    ]);
  });

  it("writes the win share with three decimals and no leading zero, and no games as .000", () => {
    const props = sampleProps((d) => {
      d.standings.tables.all[0].pct = 1;
      d.standings.tables.all[1].pct = null;
      d.standings.tables.all[2].pct = 0.5;
    });
    const { rows } = renderCard(props);
    expect(rows().slice(0, 3).map((r) => r.cells[3].textContent)).toEqual(["1.000", ".000", ".500"]);
  });

  it("swaps in the home or the away table, one button pressed at a time, and back to the season", async () => {
    const user = userEvent.setup();
    const { button, heading, rows, section } = renderCard();
    const data = sampleData();
    const order = (which: "all" | "home" | "away") => data.standings.tables[which].map((r) => names().get(r.club));
    const home = button("Home games only");
    const away = button("Away games only");
    expect(home).toHaveAttribute("aria-pressed", "false");
    expect(away).toHaveAttribute("aria-pressed", "false");

    await user.click(home);
    expect(home).toHaveAttribute("aria-pressed", "true");
    expect(heading()).toBe("Standings home");
    expect(rows().map((r) => text(r.cells[0]))).toEqual(order("home"));
    expect(text(rows()[0].cells[0])).toBe("Fenerbahce");
    expect(rows()[0].cells[3].textContent).toBe("1.000");
    // The league publishes places for the full table only: no playoff or play-in colours, and no
    // such legend, on the home or away table.
    const legend = () => [...section().querySelectorAll(".st-legend > span")].map((s) => text(s));
    expect(rows().every((r) => r.className === "")).toBe(true);
    expect(legend()).toEqual(["WL"]);

    await user.click(away);
    expect(home).toHaveAttribute("aria-pressed", "false");
    expect(away).toHaveAttribute("aria-pressed", "true");
    expect(heading()).toBe("Standings away");
    expect(rows().map((r) => text(r.cells[0]))).toEqual(order("away"));
    expect(rows().every((r) => r.className === "")).toBe(true);
    expect(legend()).toEqual(["WL"]);

    await user.click(away);
    expect(away).toHaveAttribute("aria-pressed", "false");
    expect(heading()).toBe("Standings season");
    expect(rows().map((r) => text(r.cells[0]))).toEqual(order("all"));
    expect(rows().map((r) => r.className).slice(0, 11)).toEqual([...Array(6).fill("z1"), ...Array(4).fill("z2"), ""]);
    expect(legend()).toEqual(["WL", "Playoffs (1–6)", "Play-in (7–10)"]);
    // Three full re-renders of the table take several seconds; a busy machine running the whole suite needs more than the default.
  }, 60000);

  it("has the legend just above its foot, and the Full table button in the foot", () => {
    const { section } = renderCard();
    const foot = section().querySelector(".cardfoot")!;
    const legend = foot.previousElementSibling!;
    expect(legend).toHaveClass("legend");
    expect(legend.firstChild!.textContent!.trim()).toBe("Form");
    expect([...legend.querySelectorAll(":scope > span")].map((s) => text(s))).toEqual(["WL", "Playoffs (1–6)", "Play-in (7–10)"]);
    expect(legend.querySelector(".form .w")).toHaveTextContent("W");
    expect(legend.querySelector("i.z1")).not.toBeNull();
    expect(legend.querySelector("i.z2")).not.toBeNull();
    expect(within(foot as HTMLElement).getByRole("button", { name: "Full table" })).toBeInTheDocument();
  });

  it("does not sort the compact table", async () => {
    const user = userEvent.setup();
    const { tablePanel, rows } = renderCard();
    const before = rows().map((r) => text(r.cells[0]));
    await user.click(tablePanel().querySelectorAll("thead th")[1] as HTMLElement);
    expect(rows().map((r) => text(r.cells[0]))).toEqual(before);
    expect(tablePanel().querySelector("[aria-sort]")).toBeNull();
  });

  it("before the season's first game lists every club with zeros, A to Z, and no form squares", () => {
    const { rows } = renderCard(sampleProps(beforeTheSeason));
    const az = [...names().values()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    expect(rows().map((r) => text(r.cells[0]))).toEqual(az);
    for (const r of rows()) {
      expect([...r.cells].slice(1, 4).map((c) => c.textContent)).toEqual(["0", "0", ".000"]);
      expect(r.cells[4].querySelectorAll(".form i")).toHaveLength(0);
    }
  });
});

describe("the standings card on a phone", () => {
  it("is a collapsible section that starts closed with the leader's line as its summary", () => {
    const { section } = renderCard(sampleProps(), 390);
    expect(section()).toHaveAttribute("data-fold", "closed");
    expect(section()).toHaveClass("is-shut");
    expect(section().querySelector(".fold-body")).not.toBeVisible();
    expect(section().querySelector(".fold-sum")).toHaveTextContent(/^Olympiacos lead at 11–3$/);
  });

  it("says no games have been played before the season's first game", () => {
    const { section } = renderCard(sampleProps(beforeTheSeason), 390);
    expect(section().querySelector(".fold-sum")).toHaveTextContent(/^No games played yet$/);
  });

  it("opens when its title is pressed and remembers the choice", async () => {
    const user = userEvent.setup();
    const { section, button } = renderCard(sampleProps(), 390);
    await user.click(button(/Standings/));
    expect(section()).not.toHaveClass("is-shut");
    expect(localStorage.getItem("efh-fold:dashboard:standings-card")).toBe("1");
  });
});

describe("the standings card in the built page", () => {
  const html = renderToStaticMarkup(
    <FoldPage kind="dashboard">
      <Standings />
    </FoldPage>,
  );

  it("carries the collapsible-section marking and its summary from the sample data", () => {
    expect(html).toMatch(/<section[^>]*data-fold="closed"[^>]*data-fold-id="standings-card"/);
    const [section] = new DOMParser().parseFromString(html, "text/html").querySelectorAll('[data-fold-id="standings-card"]');
    expect(section.querySelectorAll(".st-table tbody tr")).toHaveLength(20);
    expect(section.querySelector(".st-sched")).not.toBeNull();
    expect(html).toContain("<dialog");
  });
});

describe("the standings legends", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8");
  /** The declarations of the first rule whose selector list is exactly `selector`. */
  const rule = (selector: string) => {
    const at = css.indexOf(`${selector}{`);
    return at < 0 ? "" : css.slice(at + selector.length + 1, css.indexOf("}", at));
  };

  it("wrap onto a second line instead of running past the card edge: each part moves down whole, never cut", () => {
    expect(rule(".legend")).toContain("flex-wrap:wrap");
    expect(rule(".legend>*")).toBe("flex:none;max-width:100%");
    const { section } = renderCard();
    const legend = section().querySelector(".st-legend")!;
    expect(legend).toHaveClass("legend");
    expect(getComputedStyle(legend).overflow).not.toBe("hidden");
  });

  it("space the W and L squares apart with a margin, as the table rows' squares are spaced, whatever the browser's flex gap support", () => {
    expect(rule(".legend .form")).toBe("gap:0");
    expect(rule(".legend .form i")).toBe("margin:0");
    expect(rule(".legend .form i+i")).toBe("margin-left:3px");
    expect(css).not.toMatch(/\.standings \.legend \.form i\{[^}]*margin/);
    const { section } = renderCard();
    expect([...section().querySelectorAll(".st-legend .form i")].map((i) => i.textContent)).toEqual(["W", "L"]);
  });
});
