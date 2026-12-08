import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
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

  it("links to the site's YouTube channel in a new tab next to the X link, with no YouTube scripts or frames", () => {
    const { container } = render(<SiteFooter />);
    const youtube = within(screen.getByRole("contentinfo")).getByRole("link", { name: "Watch @EFHoops on YouTube" });
    expect(youtube).toHaveAttribute("href", "https://www.youtube.com/@EFHoops");
    expect(youtube).toHaveAttribute("target", "_blank");
    expect(youtube).toHaveAttribute("rel", "noopener");
    expect(youtube.querySelector(".fl-ic svg[aria-hidden='true']")).not.toBeNull();
    expect(youtube.previousElementSibling).toHaveAccessibleName("Follow @EFHoops on X");
    expect(container.querySelector("script, iframe, img")).toBeNull();
  });

  it("links to the status changes feed beside the X and YouTube links", () => {
    render(<SiteFooter />);
    const follow = screen.getByRole("contentinfo").querySelector(".ft-follow")!;
    const links = [...follow.querySelectorAll("a")];
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Follow @EFHoops on X", "https://x.com/EFHoops"],
      ["Watch @EFHoops on YouTube", "https://www.youtube.com/@EFHoops"],
      ["Status changes feed (RSS)", "/news.xml"],
    ]);
    expect(links[2].querySelector(".fl-ic svg[aria-hidden='true']")).not.toBeNull();
    expect(links[2]).not.toHaveAttribute("target");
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

describe("footer support card", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8");
  const rule = (selector: string) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return css.match(new RegExp(`(?:^|\\}|\\n)\\s*${escaped}\\{([^}]*)\\}`))?.[1] ?? "";
  };

  it("sits first in the footer, with the cup, the words and a Buy me a coffee link to Ko-fi, and no Hide", () => {
    const { container } = render(<SiteFooter />);
    const footer = screen.getByRole("contentinfo");
    const card = footer.firstElementChild!;
    expect(card).toHaveClass("tip-card");
    expect(card.querySelector(".tip-ic svg.cup")).not.toBeNull();
    expect(card.querySelector(".tip-tx b")).toHaveTextContent(/^Free, no ads, made by one fan\.$/);
    expect(card.querySelector(".tip-tx")).toHaveTextContent(
      /^Free, no ads, made by one fan\. If the site helps your fantasy team, you can say thanks with a coffee\.$/,
    );
    const link = within(card as HTMLElement).getByRole("link", { name: "Buy me a coffee" });
    expect(link).toHaveAttribute("href", "https://eurofantasyhoops.com/kofi");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener");
    expect(link.querySelector("svg.cup")).not.toBeNull();
    expect(within(card as HTMLElement).queryByRole("button")).toBeNull();
    expect(card).not.toHaveTextContent(/Hide/);
    expect(container.querySelector("script, iframe")).toBeNull();
  });

  it("is a plain card across the footer's full width: card colour, no tint, no gradient", () => {
    const card = rule(".footer .tip-card");
    expect(card).toContain("grid-column:1/-1");
    expect(card).toContain("background:var(--card)");
    expect(card).not.toMatch(/gradient|color-mix/);
    expect(card).not.toMatch(/margin-inline:-/);
  });

  it("centres the cup and the label together in the button, beating the footer's block links", () => {
    const button = rule(".footer a.tipbtn");
    expect(button).toContain("display:inline-flex");
    expect(button).toContain("align-items:center");
    expect(button).toContain("justify-content:center");
  });

  it("keeps the logo and the name on one row, as in the header, beating the footer's block links", () => {
    render(<SiteFooter />);
    const brand = within(screen.getByRole("contentinfo")).getByRole("link", { name: /Euro Fantasy Hoops/ });
    expect(brand).toHaveClass("brand");
    expect([...brand.children].map((c) => c.className)).toEqual(["mark", ""]);
    expect(rule(".footer a.brand")).toContain("display:flex");
    expect(rule(".brand")).toContain("align-items:center");
    expect(rule(".brand")).toContain("gap:10px");
  });

  it("gives each follow link one label beside its icon, so the flex gap never splits the words", () => {
    render(<SiteFooter />);
    for (const a of screen.getByRole("contentinfo").querySelectorAll(".ft-follow a")) {
      expect([...a.childNodes].map((n) => (n as Element).tagName ?? "text")).toEqual(["SPAN", "SPAN"]);
    }
  });

  it("puts the words above a full-width 44px button on a phone", () => {
    const phone = css.match(/\/\* phones: the footer card[^]*?@media \(max-width:720px\)\{([^@]*)\}/)![1];
    expect(phone).toContain(".footer .tip-card{flex-wrap:wrap");
    expect(phone).toContain(".footer .tip-card .tip-tx{flex:1 1 0");
    expect(phone).toMatch(/\.footer a\.tipbtn\{flex:1 1 100%;width:100%;height:44px[^}]*\}/);
  });
});
