import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SiteFooter from "@/components/SiteFooter";

const LEGAL =
  "Unofficial fan site. Not affiliated with or endorsed by Euroleague Basketball or the EuroLeague Fantasy Challenge. Club crests and player photos belong to their owners.";

const column = (title: string) => {
  const heading = screen.getByRole("heading", { name: title });
  return within(heading.parentElement!).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
};

describe("site footer", () => {
  it("shows the brand and the line about the site", () => {
    render(<SiteFooter />);
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: /Euro Fantasy Hoops/ })).toHaveAttribute("href", "/");
    expect(footer).toHaveTextContent(
      "Stats, form, prices and injuries for EuroLeague fantasy managers. Updated after every game.",
    );
  });

  it("links to the site's X page in a new tab, with no X scripts", () => {
    const { container } = render(<SiteFooter />);
    const x = within(screen.getByRole("contentinfo")).getByRole("link", { name: "Follow @EFHoops on X" });
    expect(x).toHaveAttribute("href", "https://x.com/EFHoops");
    expect(x).toHaveAttribute("target", "_blank");
    expect(x).toHaveAttribute("rel", "noopener");
    expect(container.querySelector("script, iframe")).toBeNull();
  });

  it("lists the Pages column", () => {
    render(<SiteFooter />);
    expect(column("Pages")).toEqual([
      ["Dashboard", "/"],
      ["Round preview", "/round-preview/"],
      ["Injury report", "/injuries/"],
      ["Player comparison", "/compare/"],
      ["Price radar", "/prices/"],
    ]);
  });

  it("lists the Site column", () => {
    render(<SiteFooter />);
    expect(column("Site")).toEqual([
      ["About the numbers", "/about/"],
      ["Privacy", "/privacy/"],
    ]);
  });

  it("prints the legal line word for word", () => {
    render(<SiteFooter />);
    expect(screen.getByText(LEGAL)).toHaveClass("legal");
  });
});
