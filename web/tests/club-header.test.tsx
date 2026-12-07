import { describe, expect, it } from "vitest";
import ClubRoute, { dynamicParams, generateMetadata, generateStaticParams } from "@/app/(site)/club/[code]/page";
import { builtClub, clubProps, renderClub, text } from "./club-helpers";
import { renderToStaticMarkup } from "react-dom/server";

const route = (code: string) => ({ params: Promise.resolve({ code }) });

describe("the club pages", () => {
  it("are one per club, at the lower-case league code, and no other", async () => {
    const params = await generateStaticParams();
    expect(params).toHaveLength(20);
    expect(params).toContainEqual({ code: "bas" });
    expect(params).toContainEqual({ code: "mad" });
    expect(params.every((p) => p.code === p.code.toLowerCase())).toBe(true);
    expect(dynamicParams).toBe(false);
  });

  it("are titled with the club's short name", async () => {
    expect((await generateMetadata(route("bas"))).title).toBe("Baskonia: EuroLeague club profile | Euro Fantasy Hoops");
  });

  it("build the page for a lower-case code and refuse an unknown one", async () => {
    const html = renderToStaticMarkup(await ClubRoute(route("bas")));
    expect(html).toContain("<h1>Baskonia</h1>");
    await expect(ClubRoute(route("xyz"))).rejects.toThrow();
    await expect(ClubRoute(route("BAS"))).rejects.toThrow();
  });
});

describe("the back link and tab bar", () => {
  it("starts with the back link to the dashboard", () => {
    const main = builtClub().querySelector("main")!;
    const back = main.firstElementChild as HTMLAnchorElement;
    expect(back.tagName).toBe("A");
    expect(back.getAttribute("class")).toBe("backlink");
    expect(back.textContent).toBe("← Back to dashboard");
    expect(back.getAttribute("href")).toBe("/");
  });

  it("shows a tab bar under the band, labelled Club sections", () => {
    const doc = builtClub();
    const bar = doc.querySelector("section.phero.cband")!.nextElementSibling!;
    expect(bar.getAttribute("class")).toBe("rowbar");
    expect(bar.querySelector(".seg")!.getAttribute("aria-label")).toBe("Club sections");
  });

  it("does not make the band or the tab bar collapsible", () => {
    const doc = builtClub();
    expect(doc.querySelector("section.cband")!.hasAttribute("data-fold")).toBe(false);
    expect(doc.querySelector(".rowbar")!.closest("[data-fold]")).toBeNull();
  });
});

describe("the header band", () => {
  it("shows the crest tile, eyebrow, short name and the three lines of facts", () => {
    const { band } = renderClub(
      clubProps("BAS", (d) => {
        d.clubs.find((c) => c.code === "BAS")!.crest_file = "images/clubs/bas.png";
        // As if the arena's own address named the city.
        d.clubPages.clubs.BAS.city = "Vitoria-Gasteiz";
      }),
    );
    expect(band().querySelector(".crestbox img")).toHaveAttribute("src", "/images/clubs/bas.png");
    expect(band().querySelector(".eyebrow")!.textContent).toBe("EuroLeague · Club");
    expect(band().querySelector("h1")!.textContent).toBe("Baskonia");
    const lines = band().querySelector(".meta")!.innerHTML.split("<br>").map((l) => text(Object.assign(document.createElement("div"), { innerHTML: l })));
    expect(lines).toEqual([
      "Season 2026-27 · 20th in the standings",
      "Vitoria-Gasteiz, Spain · Buesa Arena · 15,431 seats · official site",
      "Coaches: Paolo Galbiati, Velimir Perasovic (more than one coach this season)",
    ]);
    const site = band().querySelector(".meta a")!;
    expect(site).toHaveTextContent("official site");
    expect(site).toHaveAttribute("href", "http://www.baskonia.com");
    expect(site).toHaveAttribute("target", "_blank");
    expect(site).toHaveAttribute("rel", "noopener");
  });

  it("shows the initials placeholder on the tile when there is no crest", () => {
    const { band } = renderClub();
    expect(band().querySelector(".crestbox img")).toBeNull();
    expect(band().querySelector(".crestbox .crest.ph")).toHaveTextContent("KB");
  });

  it("shows one coach without the note", () => {
    const { band } = renderClub(clubProps("ASV"));
    expect(text(band().querySelector(".meta"))).toMatch(/Coach: Tony Parker$/);
  });

  it("leaves out every fact the data lacks, and a line with none", () => {
    const props = clubProps("BAS", (d) => {
      Object.assign(d.clubPages.clubs.BAS, { city: null, website: null, capacity: null, coaches: [] });
    });
    const { band } = renderClub(props);
    expect(band().querySelector(".meta")!.innerHTML.split("<br>")).toHaveLength(2);
    // No city means no country either: alone beside the arena, it would read as the arena's.
    expect(text(band().querySelector(".meta"))).toBe("Season 2026-27 · 20th in the standingsBuesa Arena");
    expect(band().querySelector(".meta a")).toBeNull();

    const bare = clubProps("BAS", (d) => {
      Object.assign(d.clubPages.clubs.BAS, { city: null, website: null, arena: null, capacity: null, coaches: [] });
      d.clubs.find((c) => c.code === "BAS")!.country = null;
    });
    const second = renderClub(bare);
    expect(second.band().querySelector(".meta")!.innerHTML).toBe("Season 2026-27 · 20th in the standings");
  });

  it("shows the city alone when there is no country, and the capacity only with an arena", () => {
    const props = clubProps("BAS", (d) => {
      d.clubs.find((c) => c.code === "BAS")!.country = null;
      d.clubPages.clubs.BAS.website = null;
      d.clubPages.clubs.BAS.city = "Vitoria-Gasteiz";
    });
    expect(text(renderClub(props).band().querySelector(".meta"))).toContain("Vitoria-Gasteiz · Buesa Arena · 15,431 seats");
  });

  it("shows the record as three small inline chips with the games under them", () => {
    const { band } = renderClub();
    const rec = band().querySelector(".rec")!;
    expect(rec.querySelector(".lab")!.textContent).toBe("Season record");
    const chips = [...rec.querySelectorAll(".recchips .rc")];
    expect(chips.map((c) => [c.className, c.textContent])).toEqual([
      ["rc w", "3 W"],
      ["rc l", "12 L"],
      ["rc", ".200"],
    ]);
    expect(rec.querySelectorAll(".lab")[1].textContent).toBe("15 games · −124 point difference (without overtime)");
  });

  it("writes a perfect record as 1.000 and no games as a dash", () => {
    const perfect = clubProps("BAS", (d) => (d.clubPages.clubs.BAS.record = { games: 1, wins: 1, losses: 0, win_share: 1 }));
    const perfectChips = renderClub(perfect).band().querySelectorAll(".recchips .rc");
    expect(perfectChips[2].textContent).toBe("1.000");

    const none = clubProps("BAS", (d) => (d.clubPages.clubs.BAS.record = { games: 0, wins: 0, losses: 0, win_share: null }));
    const rec = renderClub(none).band().querySelector(".rec")!;
    expect([...rec.querySelectorAll(".recchips .rc")].map((c) => c.textContent)).toEqual(["0 W", "0 L", "–"]);
    expect(rec.querySelectorAll(".lab")[1].textContent).toMatch(/^0 games/);
  });

  it("rounds the share of games won to three decimals with no leading zero", () => {
    const props = clubProps("BAS", (d) => (d.clubPages.clubs.BAS.record = { games: 14, wins: 2, losses: 12, win_share: 2 / 14 }));
    expect(renderClub(props).band().querySelectorAll(".recchips .rc")[2].textContent).toBe(".143");
  });
});

describe("the header band's place and point difference", () => {
  const lab = (props: ReturnType<typeof clubProps>) => renderClub(props).band().querySelectorAll(".rec .lab")[1].textContent;
  const first = (props: ReturnType<typeof clubProps>) => renderClub(props).band().querySelector(".meta")!.innerHTML.split("<br>")[0];

  it("writes the place as an ordinal and the point difference with a sign, zero without one", () => {
    expect(first(clubProps("OLY"))).toBe("Season 2026-27 · 1st in the standings");
    expect(lab(clubProps("OLY"))).toMatch(/ · \+116 point difference \(without overtime\)$/);
    const ordinals = [2, 3, 11, 12, 13, 21, 22].map((n) => first(clubProps("BAS", (d) => (d.clubPages.clubs.BAS.place = n))));
    expect(ordinals.map((l) => l.replace("Season 2026-27 · ", ""))).toEqual(
      ["2nd", "3rd", "11th", "12th", "13th", "21st", "22nd"].map((o) => `${o} in the standings`),
    );
    expect(lab(clubProps("BAS", (d) => (d.clubPages.clubs.BAS.point_difference = 0)))).toBe("15 games · 0 point difference (without overtime)");
  });

  it("leaves the place out when the export has none", () => {
    expect(first(clubProps("BAS", (d) => (d.clubPages.clubs.BAS.place = null)))).toBe("Season 2026-27");
  });

  it("shows the games part only before the club's first regular-season game, or with no standings row", () => {
    const unplayed = clubProps("BAS", (d) => Object.assign(d.standings.tables.all.find((r) => r.club === "BAS")!, { wins: 0, losses: 0 }));
    expect(lab(unplayed)).toBe("15 games");
    const missing = clubProps("BAS", (d) => (d.standings.tables.all = d.standings.tables.all.filter((r) => r.club !== "BAS")));
    expect(lab(missing)).toBe("15 games");
  });
});
