import { fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hintText } from "./hint-helpers";
import { renderCard, sampleData, sampleProps, text } from "./standings-helpers";

afterEach(() => vi.unstubAllGlobals());

const COLUMNS = ["Team", "W", "L", "%", "Home", "Away", "PF", "PA", "+/−", "Streak", "Form"];

async function opened(props = sampleProps()) {
  const user = userEvent.setup();
  const view = renderCard(props);
  await user.click(view.button("Full table"));
  const table = () => view.dialog().querySelector("table") as HTMLTableElement;
  const head = (name: string) => [...table().querySelectorAll("thead th")].find((th) => th.textContent === name) as HTMLElement;
  const rows = () => [...table().querySelectorAll<HTMLTableRowElement>("tbody tr")];
  const clubs = () => rows().map((r) => text(r.cells[0]).replace(/^\d+/, ""));
  return { ...view, user, table, head, rows, clubs };
}

const names = new Map(sampleData().clubs.map((c) => [c.code, c.short_name]));
const all = sampleData().standings.tables.all;
const sortedBy = (key: (r: (typeof all)[number]) => number) =>
  [...all].sort((a, b) => key(b) - key(a) || a.position - b.position).map((r) => names.get(r.club));

describe("the Full table", () => {
  it("is closed until its button is pressed, then opens headed with the round", async () => {
    const view = renderCard();
    expect(view.dialog()).not.toHaveAttribute("open");
    const { dialog } = await opened();
    expect(dialog()).toHaveAttribute("open");
    expect(text(within(dialog()).getByRole("heading"))).toBe("Full table after round 15");
  });

  it("is headed Full table alone before the season's first game", async () => {
    const { dialog } = await opened(sampleProps((d) => (d.standings.after_round = null)));
    expect(text(within(dialog()).getByRole("heading"))).toBe("Full table");
  });

  it("explains PF, PA and +/− in the shared hint, and no heading carries browser hover text", async () => {
    const { table, head } = await opened();
    expect([...table().querySelectorAll("thead th")].filter((th) => hintText(th) !== null).map((th) => th.textContent)).toEqual(["PF", "PA", "+/−"]);
    expect(hintText(head("PF"))).toBe("Points scored per game");
    expect(hintText(head("PA"))).toBe("Points allowed per game");
    expect(hintText(head("+/−"))).toBe("Point difference per game");
    expect(table().querySelectorAll("thead th[title]")).toHaveLength(0);
  });

  it("shows every column for every club, with markers and coloured differences", async () => {
    const { table, rows } = await opened();
    expect([...table().querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(COLUMNS);
    expect(rows()).toHaveLength(20);
    const first = rows()[0];
    expect(text(first.cells[0])).toBe("1Olympiacos");
    expect(first.cells[0].querySelector(".rk")).toHaveTextContent(/^1$/);
    expect([...first.cells].slice(1, 10).map((c) => c.textContent)).toEqual([
      "11", "3", ".786", "5–2", "6–1", "90.4", "81.3", "+9.1", "W4",
    ]);
    expect(first.cells[8].querySelector(".up-t")).not.toBeNull();
    expect(first.cells[10].querySelectorAll(".form i")).toHaveLength(5);
    const last = rows()[19];
    expect(last.cells[8].textContent).toBe("−8.3");
    expect(last.cells[8].querySelector(".dn-t")).not.toBeNull();
    expect(rows().map((r) => r.className)).toEqual([...Array(6).fill("z1"), ...Array(4).fill("z2"), ...Array(10).fill("")]);
  });

  it("shows dashes for a club with no games", async () => {
    const { rows } = await opened(
      sampleProps((d) => {
        Object.assign(d.standings.tables.all[19], {
          wins: 0, losses: 0, pct: null, form: [], home_record: { wins: 0, losses: 0 }, away_record: { wins: 0, losses: 0 },
          points_for_avg: null, points_against_avg: null, diff_avg: null, streak: null,
        });
      }),
    );
    expect([...rows()[19].cells].slice(1, 10).map((c) => c.textContent)).toEqual(["0", "0", ".000", "0–0", "0–0", "–", "–", "–", "–"]);
  });

  it("sorts by a clicked column, highest first, then reversed, with markers staying on their club", async () => {
    const { head, clubs, rows, user } = await opened();
    await user.click(head("PF"));
    expect(head("PF")).toHaveAttribute("aria-sort", "descending");
    expect(clubs()).toEqual(sortedBy((r) => r.points_for_avg!));
    const row = (name: string) => rows().find((r) => text(r.cells[0]).replace(/^\d+/, "") === name)!;
    expect(rows().indexOf(row("Paris"))).toBeLessThan(6);
    expect(row("Paris").className).toBe("z2");
    expect(rows().indexOf(row("Panathinaikos"))).toBeGreaterThan(9);
    expect(row("Panathinaikos").className).toBe("z1");

    await user.click(head("PF"));
    expect(head("PF")).toHaveAttribute("aria-sort", "ascending");
    expect(clubs()).toEqual(
      [...all].sort((a, b) => a.points_for_avg! - b.points_for_avg! || a.position - b.position).map((r) => names.get(r.club)),
    );

    await user.click(head("W"));
    expect(head("PF")).not.toHaveAttribute("aria-sort");
    expect(head("W")).toHaveAttribute("aria-sort", "descending");
    expect(clubs()).toEqual(sortedBy((r) => r.wins!));
  });

  it("sorts each column by its stated value", async () => {
    const { head, clubs, user } = await opened();
    const share = (w: number | null, l: number | null) => (w! + l! ? w! / (w! + l!) : 0);
    const cases: [string, (r: (typeof all)[number]) => number][] = [
      ["L", (r) => r.losses!],
      ["%", (r) => r.pct ?? 0],
      ["Home", (r) => share(r.home_record.wins, r.home_record.losses)],
      ["Away", (r) => share(r.away_record.wins, r.away_record.losses)],
      ["PA", (r) => r.points_against_avg!],
      ["+/−", (r) => r.diff_avg!],
      ["Streak", (r) => (r.streak!.result === "W" ? 1 : -1) * r.streak!.length],
      ["Form", (r) => r.form.filter((x) => x === "W").length],
    ];
    for (const [column, key] of cases) {
      await user.click(head(column));
      expect(clubs(), column).toEqual(sortedBy(key));
    }
    expect(clubs()[0]).toBe("Paris");

    await user.click(head("Team"));
    expect(clubs()).toEqual(all.map((r) => names.get(r.club)));
    await user.click(head("Team"));
    expect(clubs()).toEqual(all.map((r) => names.get(r.club)).reverse());
  });

  it("closes with its Close button", async () => {
    const { dialog, user } = await opened();
    await user.click(within(dialog()).getByRole("button", { name: "Close" }));
    expect(dialog()).not.toHaveAttribute("open");
  });

  it("closes with the Escape key", async () => {
    const { dialog, user } = await opened();
    await user.keyboard("{Escape}");
    expect(dialog()).not.toHaveAttribute("open");
  });

  it("closes with a click outside it, but not with a click inside it", async () => {
    const { dialog, user, table } = await opened();
    await user.click(table().querySelector("tbody td") as HTMLElement);
    expect(dialog()).toHaveAttribute("open");
    fireEvent.click(dialog());
    expect(dialog()).not.toHaveAttribute("open");
  });
});
