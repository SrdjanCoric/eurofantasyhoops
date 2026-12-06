import { within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import AllPlayersTable from "@/components/AllPlayersTable";
import FoldPage from "@/components/FoldPage";
import { props, renderTable, small } from "./all-players-helpers";
import { text } from "./standings-helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const KEY = "efh-follow";
const stored = () => window.localStorage.getItem(KEY);

function renderFour() {
  const view = renderTable(fourWithPlayers());
  const star = (name: string) => within(view.section()).getByRole("button", { name: `Follow ${name}` });
  const followed = () => view.button(/Followed \(/)!;
  return { ...view, star, followed };
}

/** Four rows P1–P4 with the league codes C1–C4. */
function fourWithPlayers() {
  return small(4, (r, i, d) => {
    const p = d.players.find((x) => x.code === r.code)!;
    r.code = p.code = `C${i + 1}`;
  });
}

describe("the star on each row", () => {
  it("sits at the start of the Player cell, before the photo, empty and not pressed when nobody is followed", () => {
    const { rows, star } = renderFour();
    const who = rows()[0].cells[0].querySelector(".who")!;
    expect(who.firstElementChild).toBe(star("P1"));
    expect(who.firstElementChild!.nextElementSibling).toHaveClass("av");
    expect(star("P1")).toHaveClass("star");
    expect(star("P1")).toHaveTextContent(/^☆$/);
    expect(star("P1")).toHaveAttribute("aria-pressed", "false");
  });

  it("a click fills it and presses it, a second click empties it again, and the list is written each time", async () => {
    const { star } = renderFour();
    const user = userEvent.setup();
    await user.click(star("P2"));
    expect(star("P2")).toHaveTextContent(/^★$/);
    expect(star("P2")).toHaveAttribute("aria-pressed", "true");
    expect(JSON.parse(stored()!)).toEqual(["C2"]);
    await user.click(star("P4"));
    expect(JSON.parse(stored()!)).toEqual(["C2", "C4"]);
    await user.click(star("P2"));
    expect(star("P2")).toHaveTextContent(/^☆$/);
    expect(star("P2")).toHaveAttribute("aria-pressed", "false");
    expect(JSON.parse(stored()!)).toEqual(["C4"]);
  });

  it("has a 28px click target on a desktop without moving the row", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    expect(css).toContain(".dt .star{color:var(--faint);font-size:14px;border:0;background:none;padding:7px;margin:-7px}");
  });

  it("is amber when followed, and on a phone sits at the left edge of the pinned Player cell with a finger-sized tap area", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    expect(css).toContain('#players-table .star[aria-pressed="true"]{color:var(--amber)}');
    const phone = css.match(/@media \(max-width:720px\)\{[^@]*#players-table \.who \.star[^@]*/)?.[0] ?? "";
    expect(phone).toContain("#players-table td:first-child .who{padding-left:24px}");
    expect(phone).toContain(
      "#players-table .who .star{position:absolute;left:-5px;top:50%;transform:translateY(-50%);margin:0;padding:12px 6px;font-size:17px}",
    );
  });

  it("makes no network request when clicked", async () => {
    const fetch = vi.fn();
    const beacon = vi.fn();
    vi.stubGlobal("fetch", fetch);
    Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
    const { star } = renderFour();
    await userEvent.setup().click(star("P1"));
    expect(fetch).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
  });
});

describe("where the followed players are remembered", () => {
  it("reads the stored list when the page opens: those stars are filled and counted", () => {
    window.localStorage.setItem(KEY, JSON.stringify(["C3", "C1"]));
    const { star, followed } = renderFour();
    expect(star("P1")).toHaveAttribute("aria-pressed", "true");
    expect(star("P3")).toHaveTextContent(/^★$/);
    expect(star("P2")).toHaveAttribute("aria-pressed", "false");
    expect(text(followed())).toBe("★ Followed (2)");
  });

  it("nobody is followed when nothing is stored yet", () => {
    const { followed, rows } = renderFour();
    expect(text(followed())).toBe("☆ Followed (0)");
    expect(rows().every((r) => r.querySelector(".star")!.getAttribute("aria-pressed") === "false")).toBe(true);
  });

  it.each([["not JSON", "{"], ["the mock-up's object shape", '{"C1":1}'], ["a list with a number", '["C1",2]'], ["a string", '"C1"'], ["null", "null"]])(
    "a value that is %s counts as nobody followed and is overwritten at the next click",
    async (_, value) => {
      window.localStorage.setItem(KEY, value);
      const { star, followed } = renderFour();
      expect(text(followed())).toBe("☆ Followed (0)");
      expect(star("P1")).toHaveAttribute("aria-pressed", "false");
      await userEvent.setup().click(star("P2"));
      expect(JSON.parse(stored()!)).toEqual(["C2"]);
    },
  );

  it("a stored code with no row is not counted and stays in storage", async () => {
    window.localStorage.setItem(KEY, JSON.stringify(["GONE", "C1"]));
    const { star, followed } = renderFour();
    expect(text(followed())).toBe("★ Followed (1)");
    await userEvent.setup().click(star("P2"));
    expect(JSON.parse(stored()!)).toEqual(["GONE", "C1", "C2"]);
    expect(text(followed())).toBe("★ Followed (2)");
  });

  it("when the browser refuses storage the stars and the filter still work, with no error", async () => {
    const refuse = () => {
      throw new DOMException("refused", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    const { star, followed, names } = renderFour();
    const user = userEvent.setup();
    await user.click(star("P3"));
    expect(star("P3")).toHaveAttribute("aria-pressed", "true");
    expect(text(followed())).toBe("★ Followed (1)");
    await user.click(followed());
    expect(names()).toEqual(["P3"]);
  });
});

describe("the Followed (n) button", () => {
  it("counts the followed players at once and switches the followed-only filter on and off", async () => {
    const { star, followed, names, count } = renderFour();
    const user = userEvent.setup();
    expect(followed()).toHaveAttribute("aria-pressed", "false");
    await user.click(star("P1"));
    await user.click(star("P3"));
    expect(text(followed())).toBe("★ Followed (2)");
    await user.click(followed());
    expect(followed()).toHaveAttribute("aria-pressed", "true");
    expect(names()).toEqual(["P1", "P3"]);
    expect(count()).toBe("2 of 4 players");
    await user.click(followed());
    expect(followed()).toHaveAttribute("aria-pressed", "false");
    expect(names()).toEqual(["P1", "P2", "P3", "P4"]);
    expect(count()).toBe("4 players");
  });

  it("combines with the other filters", async () => {
    const p = small(4, (r, i, d) => {
      const pl = d.players.find((x) => x.code === r.code)!;
      r.code = pl.code = `C${i + 1}`;
      r.position = (["G", "F", "G", "G"] as const)[i];
    });
    window.localStorage.setItem(KEY, JSON.stringify(["C1", "C2", "C4"]));
    const { button, picker, names, count } = renderTable(p);
    const user = userEvent.setup();
    await user.click(button(/Followed \(/)!);
    await user.selectOptions(picker("Position")!, "Guard");
    expect(names()).toEqual(["P1", "P4"]);
    expect(count()).toBe("2 of 4 players");
  });

  it("hides a row at once when its player is un-followed while the filter is on", async () => {
    window.localStorage.setItem(KEY, JSON.stringify(["C1", "C2"]));
    const { star, followed, names } = renderFour();
    const user = userEvent.setup();
    await user.click(followed());
    expect(names()).toEqual(["P1", "P2"]);
    await user.click(star("P1"));
    expect(names()).toEqual(["P2"]);
    expect(text(followed())).toBe("★ Followed (1)");
  });

  it("is off when the page opens again", async () => {
    window.localStorage.setItem(KEY, JSON.stringify(["C1"]));
    const first = renderFour();
    await userEvent.setup().click(first.followed());
    first.unmount();
    const again = renderFour();
    expect(again.followed()).toHaveAttribute("aria-pressed", "false");
    expect(again.names()).toEqual(["P1", "P2", "P3", "P4"]);
  });
});

describe("the built page", () => {
  it("has one empty star per row and a Followed (0) button", () => {
    const html = renderToStaticMarkup(
      <FoldPage kind="dashboard">
        <AllPlayersTable {...props()} />
      </FoldPage>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const rows = doc.querySelectorAll("#players-table tbody tr");
    expect(rows.length).toBeGreaterThan(0);
    expect(doc.querySelectorAll("tbody tr td:first-child .who > button.star")).toHaveLength(rows.length);
    expect(doc.querySelector("#p-filters .follow-btn")?.textContent).toBe("☆ Followed (0)");
  });
});
