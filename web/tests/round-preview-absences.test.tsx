import { fireEvent, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import RoundPreviewRoute from "@/app/(site)/round-preview/page";
import { foldKey } from "@/lib/fold";
import { props, renderPage } from "./round-preview-helpers";
import { sampleData } from "./standings-helpers";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const card = (container: ParentNode) => container.querySelector('[data-fold-id="pv-absences"]') as HTMLElement;
const clubCards = (container: ParentNode) => [...card(container).querySelectorAll<HTMLElement>(".abscard")];
/** A club card's lines as [name, href, status, status class, round text]. */
const lines = (club: HTMLElement) =>
  [...club.querySelectorAll(".ab")].map((ab) => [
    ab.querySelector("a")!.textContent,
    ab.querySelector("a")!.getAttribute("href"),
    ab.querySelector(".stt")!.textContent,
    ab.querySelector(".stt")!.className,
    ab.querySelector(".mt")!.textContent,
  ]);

describe("the card 'Absences'", () => {
  it("has its heading and the 'Full injury report →' link to /injuries/", () => {
    const { container } = renderPage();
    const head = card(container).querySelector(".ch")!;
    expect(head.querySelector("h2")).toHaveTextContent(/^Absences$/);
    const link = head.querySelector("a.backlink")!;
    expect([link.textContent, link.getAttribute("href")]).toEqual(["Full injury report →", "/injuries/"]);
  });

  it("has one club card per club of the round, in the file's order, titled with the crest and name linking to the club page", () => {
    const { container } = renderPage();
    const cards = clubCards(container);
    const file = sampleData().roundPreview.absences;
    expect(cards.map((c) => c.getAttribute("data-fold-id"))).toEqual(file.map((c) => `pv-abs-${c.club.toLowerCase()}`));
    expect(cards).toHaveLength(20);
    const title = cards[0].querySelector("h3 a")!;
    expect(title.getAttribute("href")).toBe("/club/mad/");
    expect(title).toHaveTextContent(/^RMReal Madrid$/);
    expect(title.querySelector(".crest")).not.toBeNull();
  });

  it("lists each player with his name linking to his page, his status as coloured text without a pill, and the round", () => {
    const { container } = renderPage();
    const paris = clubCards(container).find((c) => c.getAttribute("data-fold-id") === "pv-abs-prs")!;
    expect(lines(paris)).toEqual([
      ["Tyson Etienne", "/player/tyson-etienne/", "Not in squad", "stt st-nis", "Applies to R16"],
      ["Daulton Hommes", "/player/daulton-hommes/", "Uncertain", "stt st-unk", "Applies to R16"],
      ["Maozinha Pereira", "/player/maozinha-pereira/", "Uncertain", "stt st-unk", "Applies to R16"],
    ]);
    expect(card(container).querySelector(".pill")).toBeNull();
  });

  it("names every status and writes the round each applies to", () => {
    const { container } = renderPage(
      props((d) => {
        const paris = d.roundPreview.absences.find((c) => c.club === "PRS")!;
        const [a, b, c] = paris.players;
        paris.players = [
          { ...a, status: "out", applies: "season_over" },
          { ...b, status: "doubtful", applies: "round" },
          { ...c, status: "gtd", applies: "round" },
          { ...a, status: "expected", applies: "expected" },
        ];
      }),
    );
    const paris = clubCards(container).find((c) => c.getAttribute("data-fold-id") === "pv-abs-prs")!;
    expect(lines(paris).map(([, , status, style, round]) => [status, style, round])).toEqual([
      ["Out", "stt st-out", "Rest of the season"],
      ["Doubtful", "stt st-doubt", "Applies to R16"],
      ["Game-time decision", "stt st-gtd", "Applies to R16"],
      ["Expected", "stt st-exp", "Expected in round 16"],
    ]);
  });

  it("says 'No absences reported.' for a club with nobody listed", () => {
    const { container } = renderPage(props((d) => (d.roundPreview.absences.find((c) => c.club === "PRS")!.players = [])));
    const paris = clubCards(container).find((c) => c.getAttribute("data-fold-id") === "pv-abs-prs")!;
    expect(paris.querySelector(".ab")).toBeNull();
    expect(paris.querySelector(".fold-body")).toHaveTextContent(/^No absences reported\.$/);
  });

  it("ends with the footer sentence, its time worked out in the browser, and its link to the injury report", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T15:29:50Z"));
    const { container } = renderPage();
    const foot = card(container).querySelector("p.foot")!;
    expect(foot).toHaveTextContent(
      /^Collected from club announcements and press reports\. Updated 5 minutes ago\. The injury report has the note and source for each player\.$/,
    );
    const link = within(foot as HTMLElement).getByRole("link", { name: "injury report" });
    expect(link).toHaveAttribute("href", "/injuries/");
  });

  it("explains every status under the list", () => {
    const { container } = renderPage();
    expect(card(container).querySelector("p.status-key")).toHaveTextContent(
      "Expected: Expected to play, but not confirmed. Game-time decision: The call is made just before the game. Not in squad: Was not in the squad for the last round played. The reason is unknown. This is not injury information. Doubtful: Unlikely to play, but there is a chance. Out: Will not play. Uncertain: The status is unclear or not known yet.",
    );
  });

  it("leaves the time out of the footer when the injury list has none, and out of the built page", () => {
    const { container } = renderPage(props((d) => (d.injuries.updated_at = null)));
    expect(card(container).querySelector("p.foot")).toHaveTextContent(
      /^Collected from club announcements and press reports\. The injury report has the note and source for each player\.$/,
    );
    const doc = parse(renderToStaticMarkup(<RoundPreviewRoute />));
    expect(doc.querySelector('[data-fold-id="pv-absences"] p.foot')!.textContent).not.toMatch(/Updated/);
  });
});

describe("the Absences card on a phone", () => {
  it("starts closed, with each club card closed, in the built page", () => {
    const doc = parse(renderToStaticMarkup(<RoundPreviewRoute />));
    expect(doc.querySelector('[data-fold-id="pv-absences"]')!.getAttribute("data-fold")).toBe("closed");
    const clubs = [...doc.querySelectorAll('[data-fold-id^="pv-abs-"]')];
    expect(clubs).toHaveLength(20);
    expect(clubs.every((c) => c.getAttribute("data-fold") === "closed")).toBe(true);
  });

  it("sums up the listed players, the clubs with someone listed and those out", () => {
    const file = sampleData().roundPreview.absences;
    const listed = file.reduce((n, c) => n + c.players.length, 0);
    const out = file.reduce((n, c) => n + c.players.filter((p) => p.status === "out").length, 0);
    const { container } = renderPage(props(), 390);
    expect(within(card(container)).getAllByRole("button")[0]).toHaveAttribute("aria-expanded", "false");
    expect(card(container).querySelector(".fold-sum")).toHaveTextContent(
      new RegExp(`^${listed} listed at 20 clubs · ${out} out$`),
    );
  });

  it("leaves ' · 0 out' out and counts only clubs with someone listed", () => {
    const { container } = renderPage(
      props((d) => {
        for (const c of d.roundPreview.absences) c.players = c.club === "PRS" ? c.players : [];
      }),
      390,
    );
    expect(card(container).querySelector(".fold-sum")).toHaveTextContent(/^3 listed at 1 clubs$/);
  });

  it("sums up each club card as '<n> listed · <out> out', without ' · 0 out', or 'No absences reported'", () => {
    const { container } = renderPage(props((d) => (d.roundPreview.absences.find((c) => c.club === "HTA")!.players = [])), 390);
    const sum = (code: string) => card(container).querySelector(`[data-fold-id="pv-abs-${code}"] .fold-sum`)!.textContent;
    expect([sum("mad"), sum("prs"), sum("hta")]).toEqual(["13 listed · 5 out", "3 listed", "No absences reported"]);
  });

  it("remembers the visitor's choice for the card and for a club card", () => {
    const first = renderPage(props(), 390);
    fireEvent.click(within(card(first.container)).getByRole("button", { name: /^Absences/ }));
    const madrid = card(first.container).querySelector('[data-fold-id="pv-abs-mad"]') as HTMLElement;
    fireEvent.click(within(madrid).getByRole("button"));
    expect(localStorage.getItem(foldKey("round", "pv-absences"))).toBe("1");
    expect(localStorage.getItem(foldKey("round", "pv-abs-mad"))).toBe("1");
    first.unmount();
    const again = renderPage(props(), 390);
    expect(card(again.container)).not.toHaveClass("is-shut");
    expect(card(again.container).querySelector('[data-fold-id="pv-abs-mad"]')).not.toHaveClass("is-shut");
    expect(card(again.container).querySelector('[data-fold-id="pv-abs-prs"]')).toHaveClass("is-shut");
  });
});
