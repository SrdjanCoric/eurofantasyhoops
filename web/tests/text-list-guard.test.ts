import { describe, expect, it } from "vitest";
import { AS_WRITTEN, leftovers, markedList, unlisted } from "@/lib/text-guard";

const page = (html: string) => new DOMParser().parseFromString(`<main>${html}</main>`, "text/html").body;
const DATA = ["Mike James", "Real Madrid", "MAD"];

describe("the guard against new English", () => {
  it("wraps every entry of a list, plural forms included", () => {
    expect(markedList({ a: "Out", b: { one: "{count} game", other: "{count} games" } })).toEqual({
      a: "⟦Out⟧",
      b: { one: "⟦{count} game⟧", other: "⟦{count} games⟧" },
    });
  });

  it("finds words that come from neither the list, the data nor the kept terms", () => {
    expect(unlisted("⟦Out of round⟧ 16. Ankle sprain", DATA)).toBe("Ankle sprain");
    expect(unlisted("Mike James · MAD · 12.5 PIR · Thu 4 Dec", DATA)).toBe("");
    expect(unlisted("⟦What ⟦PIR⟧ means⟧", DATA)).toBe("");
  });

  it("fails a page with unlisted text, and names it", () => {
    expect(leftovers(page(`<h2>⟦Injuries⟧</h2><p>Back soon</p>`), DATA)).toEqual(['text "Back soon" → Back soon']);
  });

  it("fails a page with an unlisted title, aria-label, placeholder or hint", () => {
    const found = leftovers(
      page(`<a title="Open page">⟦Go⟧</a><nav aria-label="Pages"></nav><input placeholder="⟦Find⟧"><b data-hint="Hint here">12</b>`),
      DATA,
    );
    expect(found).toEqual(['a title="Open page" → Open page', 'nav aria-label="Pages" → Pages', 'b data-hint="Hint here" → Hint here']);
  });

  it("passes listed text, data, numbers, kept terms and marked-up parts of a listed text", () => {
    const html = `<p>⟦Follow <b>@EFHoops</b> on X⟧</p><p>Real Madrid 85 – 80 MAD</p><p>PTS REB AST +/−</p>`;
    expect(leftovers(page(html), DATA)).toEqual([]);
  });

  it("passes text the page marks as written by the source or the owner", () => {
    expect(leftovers(page(`<p><span ${AS_WRITTEN}>Plantar fasciitis</span>⟦.⟧</p>`), DATA)).toEqual([]);
    expect(leftovers(page(`<p><span>Plantar fasciitis</span>⟦.⟧</p>`), DATA)).toEqual(['text "Plantar fasciitis" → Plantar fasciitis']);
  });

  it("passes a listed text whose placeholder holds a part marked as written", () => {
    // "⟦Coach: <span>Names</span>⟧": the text nodes "⟦Coach: " and "⟧" are inside the marks only with the names left out.
    expect(leftovers(page(`<p>⟦Coach: <span ${AS_WRITTEN}>Željko Obradović</span>⟧</p>`), DATA)).toEqual([]);
    expect(leftovers(page(`<p>Coach: <span ${AS_WRITTEN}>Željko Obradović</span></p>`), DATA)).toEqual(['text "Coach: " → Coach']);
  });

  it("passes the Central European zone names the tip-off formatter writes", () => {
    expect(unlisted("Thu 4 Dec, 18:30 CET", DATA)).toBe("");
    expect(unlisted("Thu 4 Jun, 18:30 CEST", DATA)).toBe("");
  });
});
