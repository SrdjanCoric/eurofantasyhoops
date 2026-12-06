import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import FoldPage from "@/components/FoldPage";
import InjuryCard from "@/components/InjuryCard";
import InjuryReport from "@/components/InjuryReport";
import { injuryCardProps, type InjuryCardProps } from "@/lib/injury-card";
import type { InjuryStatus, SiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { sampleData } from "./standings-helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

/** The card's props from the sample data; a photo_file or crest_file is served at "/<file>". */
function props(edit?: (data: SiteData) => void): InjuryCardProps {
  return injuryCardProps(sampleData(edit), (file) => (file === null ? null : `/${file}`));
}

const nobodyListed = (d: SiteData) => {
  d.injuries.entries = [];
};

function renderCard(p: InjuryCardProps = props(), width = 1280) {
  fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="dashboard">
      <InjuryCard {...p} />
    </FoldPage>,
  );
  const card = () => view.container.querySelector('[data-fold-id="inj-card"]') as HTMLElement;
  const rows = () => [...card().querySelectorAll<HTMLElement>(".list .lr")];
  const badge = () => card().querySelector(".cnt") as HTMLElement;
  const status = () => within(card()).getByRole("combobox", { name: "Status" }) as HTMLSelectElement;
  const club = () => within(card()).getByRole("combobox", { name: "Club" }) as HTMLSelectElement;
  const options = (select: HTMLSelectElement) => [...select.options].map((o) => o.textContent);
  return { ...view, card, rows, badge, status, club, options };
}

const name = (r: HTMLElement) => r.querySelector(".inj-name")?.textContent;
const pill = (r: HTMLElement) => r.querySelector(".pill") as HTMLElement;

describe("the Injury report card", () => {
  it("is headed Injury report with a badge counting every entry", () => {
    const { card, badge } = renderCard();
    expect(within(card()).getByRole("heading", { level: 2 })).toHaveTextContent(/^Injury report$/);
    expect(badge()).toHaveTextContent(/^121$/);
  });

  it("lists every entry once: photo, name and position letter, note, pill, then crest", () => {
    const { rows } = renderCard(
      props((d) => {
        d.players.find((p) => p.code === "012879")!.photo_file = "images/players/012879.png";
        d.clubs.find((c) => c.code === "BAR")!.crest_file = "images/clubs/BAR.png";
      }),
    );
    const entries = sampleData().injuries.entries;
    expect(rows().map((r) => r.dataset.code).sort()).toEqual(entries.map((e) => e.player_code).sort());
    const row = (code: string) => rows().find((r) => r.dataset.code === code)!;
    const first = row("012879");
    expect(name(first)).toBe("Abdu Kone C");
    expect(first.querySelector(".inj-name .mt")).toHaveTextContent(/^C$/);
    expect(first.querySelector(".inj-note")).toHaveTextContent(/^Coach's decision\. On the injury report for round 16\. No details given\.$/);
    expect(pill(first)).toHaveTextContent(/^Uncertain$/);
    expect(first.querySelector("img.av.lg")).toHaveAttribute("src", "/images/players/012879.png");
    expect(first.lastElementChild).toHaveClass("crest");
    expect(first.lastElementChild).toHaveAttribute("src", "/images/clubs/BAR.png");
    const second = row(entries[1].player_code);
    expect(second.querySelector(".av.ph.lg")).toHaveTextContent("AL");
    expect(second.lastElementChild).toHaveClass("crest", "ph");
    expect(second.lastElementChild).toHaveTextContent("VI");
  });

  it("does not link the rows", () => {
    const { card } = renderCard();
    expect(card().querySelectorAll(".list a")).toHaveLength(0);
  });

  it("leaves the position letter out when players.json has no position", () => {
    const { rows } = renderCard(props((d) => (d.players.find((p) => p.code === "012879")!.position = null)));
    const kone = rows().find((r) => r.dataset.code === "012879")!;
    expect(name(kone)).toBe("Abdu Kone");
    expect(kone.querySelector(".mt")).toBeNull();
  });

  it("labels and styles each of the six statuses", () => {
    const keys: InjuryStatus[] = ["out", "doubtful", "gtd", "expected", "not_in_squad", "unknown"];
    const data = sampleData();
    const codes = data.injuries.entries.slice(0, 6).map((e) => e.player_code);
    const { rows } = renderCard(props((d) => keys.forEach((k, i) => (d.injuries.entries[i].status = k))));
    const row = (code: string) => rows().find((r) => r.dataset.code === code)!;
    expect(codes.map((c) => [pill(row(c)).textContent, pill(row(c)).className])).toEqual([
      ["Out", "pill st-out"],
      ["Doubtful", "pill st-doubt"],
      ["Game-time decision", "pill st-gtd"],
      ["Expected", "pill st-exp"],
      ["Not in squad", "pill st-nis"],
      ["Uncertain", "pill st-unk"],
    ]);
  });

  it("scrolls the list inside the card and links to the full injury report", () => {
    const { card } = renderCard();
    expect(card().querySelector(".list")).toHaveClass("scroll", "fill");
    expect(within(card()).getByRole("link", { name: "Full injury report →" })).toHaveAttribute("href", "/injuries/");
  });
});

describe("the Injury report pickers", () => {
  it("offer every status with entries, in the mock-up's order, each with its count", () => {
    const { status, options } = renderCard();
    expect(options(status())).toEqual([
      "All statuses (121)",
      "Expected (7)",
      "Game-time decision (3)",
      "Not in squad (30)",
      "Doubtful (2)",
      "Out (38)",
      "Uncertain (41)",
    ]);
  });

  it("offer every club with entries, by abbreviation A to Z, each with its count", () => {
    const { club, options } = renderCard();
    expect(options(club())).toEqual([
      "All clubs (20)",
      "ASV (7)", "BAR (8)", "BAY (7)", "BJK (6)", "CZV (7)", "DUB (5)", "EFS (7)", "FBT (5)", "HTA (4)", "KBA (6)",
      "MIL (5)", "MTA (5)", "OLY (6)", "PAO (6)", "PAR (7)", "PBB (3)", "RMB (13)", "VBC (4)", "VIR (6)", "ZAL (4)",
    ]);
  });

  it("leave out a status and a club with no entries", () => {
    const { status, club, options } = renderCard(
      props((d) => {
        d.injuries.entries = d.injuries.entries.filter((e) => e.status !== "doubtful" && e.club !== "BAR");
      }),
    );
    expect(options(status())).not.toContainEqual(expect.stringMatching(/^Doubtful/));
    expect(options(status())).toHaveLength(6);
    expect(options(club())[0]).toBe("All clubs (19)");
    expect(options(club())).not.toContainEqual(expect.stringMatching(/^BAR/));
  });
});

describe("filtering the Injury report", () => {
  it("shows only the rows with the chosen status and counts them in the badge", async () => {
    const user = userEvent.setup();
    const { rows, badge, status } = renderCard();
    await user.selectOptions(status(), "out");
    expect(rows()).toHaveLength(38);
    expect(rows().every((r) => pill(r).textContent === "Out")).toBe(true);
    expect(badge()).toHaveTextContent(/^38$/);
  });

  it("shows only rows matching both pickers, and the picker counts stay the totals", async () => {
    const user = userEvent.setup();
    const { rows, badge, status, club, options } = renderCard();
    await user.selectOptions(club(), "RMB");
    expect(rows()).toHaveLength(13);
    expect(badge()).toHaveTextContent(/^13$/);
    await user.selectOptions(status(), "out");
    const expected = sampleData().injuries.entries.filter((e) => e.club === "MAD" && e.status === "out");
    expect(expected.length).toBeGreaterThan(0);
    expect(rows().map((r) => r.dataset.code).sort()).toEqual(expected.map((e) => e.player_code).sort());
    expect(badge()).toHaveTextContent(new RegExp(`^${expected.length}$`));
    expect(options(status())).toContain("Out (38)");
    expect(options(club())).toContain("BAR (8)");
    await user.selectOptions(status(), "");
    await user.selectOptions(club(), "");
    expect(rows()).toHaveLength(121);
    expect(badge()).toHaveTextContent(/^121$/);
  });

  it("says no players match both filters when none do", async () => {
    const user = userEvent.setup();
    const { card, rows, badge, status, club } = renderCard();
    await user.selectOptions(club(), "PBB");
    await user.selectOptions(status(), "gtd");
    expect(rows()).toHaveLength(0);
    expect(badge()).toHaveTextContent(/^0$/);
    expect(card()).toHaveTextContent("No players match both filters.");
  });

  it("moves the list back to its top when either picker changes", async () => {
    const user = userEvent.setup();
    const { card, status, club } = renderCard();
    const list = card().querySelector(".list") as HTMLElement;
    list.scrollTop = 200;
    await user.selectOptions(status(), "unknown");
    expect(list.scrollTop).toBe(0);
    list.scrollTop = 200;
    await user.selectOptions(club(), "BAR");
    expect(list.scrollTop).toBe(0);
  });
});

describe("the Injury report with nobody listed", () => {
  it("shows a zero badge, only the All options, and says nobody is listed", () => {
    const { card, rows, badge, status, club, options } = renderCard(props(nobodyListed));
    expect(badge()).toHaveTextContent(/^0$/);
    expect(options(status())).toEqual(["All statuses (0)"]);
    expect(options(club())).toEqual(["All clubs (0)"]);
    expect(rows()).toHaveLength(0);
    expect(card()).toHaveTextContent("No players are listed.");
    expect(card()).not.toHaveTextContent("No players match both filters.");
  });
});

describe("the Injury report on a phone", () => {
  it("is a collapsible section that starts open", () => {
    const { card } = renderCard(props(), 390);
    expect(card()).toHaveAttribute("data-fold", "open");
    expect(card()).not.toHaveClass("is-shut");
    expect(card().querySelector(".fold-body")).toBeVisible();
  });

  it("shows how many are listed and how many are out while closed, whatever the filters", async () => {
    const user = userEvent.setup();
    const { card, status } = renderCard(props(), 390);
    await user.selectOptions(status(), "gtd");
    await user.click(within(card()).getByRole("button", { name: /Injury report/ }));
    expect(card()).toHaveClass("is-shut");
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^121 listed · 38 out$/);
    expect(localStorage.getItem("efh-fold:dashboard:inj-card")).toBe("0");
  });

  it("leaves the out part out when nobody is out", () => {
    localStorage.setItem("efh-fold:dashboard:inj-card", "0");
    const { card } = renderCard(props((d) => d.injuries.entries.forEach((e) => e.status === "out" && (e.status = "doubtful"))), 390);
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^121 listed$/);
  });

  it("leaves the counts out of the status picker, so its half-width box does not cut them", () => {
    const { status, options } = renderCard(props(), 390);
    expect(options(status())[0]).toBe("All statuses");
    expect(options(status()).every((o) => !/\(\d+\)$/.test(o ?? ""))).toBe(true);
    expect(options(renderCard(props(), 1280).status())[0]).toMatch(/^All statuses \(\d+\)$/);
  });

  it("says nobody is listed in the summary when the list is empty", () => {
    localStorage.setItem("efh-fold:dashboard:inj-card", "0");
    const { card } = renderCard(props(nobodyListed), 390);
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^No players are listed\.$/);
  });
});

describe("the Injury report in the built page", () => {
  const html = renderToStaticMarkup(
    <FoldPage kind="dashboard">
      <InjuryReport />
    </FoldPage>,
  );
  const doc = new DOMParser().parseFromString(html, "text/html");
  const card = doc.querySelector('[data-fold-id="inj-card"]')!;

  it("has one row per entry of injuries.json, a badge equal to that number, and the link", () => {
    const entries = sampleData().injuries.entries.length;
    expect(card.querySelectorAll(".list .lr")).toHaveLength(entries);
    expect(card.querySelector(".cnt")?.textContent).toBe(String(entries));
    expect(card.querySelector('a[href="/injuries/"]')?.textContent).toBe("Full injury report →");
  });

  it("marks the card as a collapsible section that starts open", () => {
    expect(html).toMatch(/<section[^>]*data-fold="open"[^>]*data-fold-id="inj-card"/);
  });

  it("builds the summary line from the sample data", () => {
    expect(props().summary).toBe("121 listed · 38 out");
  });
});
