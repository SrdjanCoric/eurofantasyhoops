import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import RootLayout from "@/app/(site)/layout";
import NotFound, { metadata } from "@/app/(site)/not-found";

vi.mock("next/navigation", () => ({ usePathname: () => "/nowhere/" }));

const LEGAL =
  "Unofficial fan site. Not affiliated with or endorsed by Euroleague Basketball or the EuroLeague Fantasy Challenge. Club crests and player photos belong to their owners.";

/** The not-found page inside the site layout, as the build writes it into 404.html. */
function page(): Document {
  const html = renderToStaticMarkup(
    <RootLayout>
      <NotFound />
    </RootLayout>,
  );
  return new DOMParser().parseFromString(html, "text/html");
}

const squash = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

describe("the not-found page", () => {
  it("shows its heading, its sentence and links to the dashboard, the round preview and the injury report", () => {
    const main = page().querySelector("main")!;
    expect([...main.querySelectorAll("h1")].map((h) => h.textContent)).toEqual(["Page not found"]);
    expect(squash(main.querySelector("p")!.textContent)).toBe("That page does not exist, or it has moved.");
    expect([...main.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Dashboard", "/"],
      ["Round preview", "/round-preview/"],
      ["Injury report", "/injuries/"],
    ]);
  });

  it("keeps the normal header and footer, with the footer's legal line", () => {
    const doc = page();
    expect(doc.querySelector("header")).not.toBeNull();
    expect(doc.querySelectorAll("h1")).toHaveLength(1);
    expect(squash(doc.querySelector("footer .legal")!.textContent)).toBe(LEGAL);
  });

  it("has its own title and tells search engines not to index it", () => {
    expect(metadata).toEqual({ title: "Page not found | Euro Fantasy Hoops", robots: { index: false } });
  });
});
