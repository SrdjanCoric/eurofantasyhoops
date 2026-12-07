import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import PricesRoute from "@/app/(site)/prices/page";
import FoldPage from "@/components/FoldPage";
import PlayerPrice from "@/components/PlayerPrice";
import PricesPage from "@/components/PricesPage";
import { playerPageProps } from "@/lib/player-page";
import { priceCardProps } from "@/lib/player-season";
import { pricesAsOf } from "@/lib/prices";
import { image } from "./club-helpers";
import { lockFor } from "./member-helpers";
import { sampleData } from "./standings-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/player/moses-wright/",
}));

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const SLUG = "moses-wright";

describe("the prices date from status.json", () => {
  it("reads as the day with the month's short name and no leading zero, and is absent without a date", () => {
    expect(pricesAsOf("2026-12-04")).toBe("Prices as of 4 Dec 2026");
    expect(pricesAsOf("2026-11-26")).toBe("Prices as of 26 Nov 2026");
    expect(pricesAsOf(null)).toBeNull();
  });
});

describe("the price radar's Prices as of line", () => {
  it("shows a signed-out visitor the public date under the heading and lead, above the locked block", () => {
    const doc = parse(
      renderToStaticMarkup(
        <FoldPage kind="prices">
          <PricesPage lock={lockFor("price-radar", "/prices/")} lead="Lead." asOf={pricesAsOf("2026-11-26")} data={null} />
        </FoldPage>,
      ),
    );
    const line = doc.querySelector(".pagehead .lead + .asof")!;
    expect(line.textContent).toBe("Prices as of 26 Nov 2026");
    expect(doc.querySelector(".locked")).not.toBeNull();
    expect(line.compareDocumentPosition(doc.querySelector(".locked")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is left out when status.json has no date", () => {
    const doc = parse(
      renderToStaticMarkup(
        <FoldPage kind="prices">
          <PricesPage lock={lockFor("price-radar", "/prices/")} lead="Lead." asOf={pricesAsOf(null)} data={null} />
        </FoldPage>,
      ),
    );
    expect(doc.querySelector(".asof")).toBeNull();
    expect(doc.body.textContent).not.toMatch(/Prices as of/);
  });

  it("is drawn on the built page from status.json", () => {
    const doc = parse(renderToStaticMarkup(PricesRoute()));
    expect(doc.querySelector(".pagehead .asof")!.textContent).toBe(pricesAsOf(sampleData().status.prices_as_of));
  });
});

describe("the player page's price card", () => {
  const card = (asOf: string | null) =>
    parse(
      renderToStaticMarkup(
        <FoldPage kind="player">
          <PlayerPrice {...priceCardProps({ current: 15.1, season_change: 0.4, highest: 15.1, lowest: 14.7, rounds: [] }, 4096)} asOf={asOf} />
        </FoldPage>,
      ),
    );

  it("ends with the same Prices as of line", () => {
    const section = card("Prices as of 26 Nov 2026").querySelector('[data-fold-id="pl-price"]')!;
    const line = section.querySelector(".foot.asof")!;
    expect(line.textContent).toBe("Prices as of 26 Nov 2026");
    expect([...section.querySelectorAll("*")].at(-1)).toBe(line);
  });

  it("leaves the line out without a date", () => {
    expect(card(null).querySelector(".asof")).toBeNull();
  });

  it("takes the date from status.json on the built page", async () => {
    const data = sampleData();
    expect(playerPageProps(data, SLUG, image)!.price.asOf).toBe(pricesAsOf(data.status.prices_as_of));
    expect(playerPageProps(sampleData((d) => (d.status.prices_as_of = null)), SLUG, image)!.price.asOf).toBeNull();
    const doc = parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug: SLUG }) })));
    expect(doc.querySelector('[data-fold-id="pl-price"] .asof')!.textContent).toBe("Prices as of 4 Dec 2026");
  });
});
