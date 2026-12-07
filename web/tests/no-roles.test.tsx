import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AboutRoute from "@/app/(site)/about/page";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import AllPlayers from "@/components/AllPlayers";
import { NO_FILTERS } from "@/lib/all-players-filters";
import { GLOSSARY_OWN } from "@/lib/glossary";
import { renderTable, small } from "./all-players-helpers";
import { SAMPLE } from "./standings-helpers";
import { layoutHtml, parse, squash } from "./text-page-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));

/** The five role names the export can give a player. */
const ROLE_NAMES = /Creator|Go-to scorer|Shooter|Inside scorer|Role player/;

describe("no player roles on the site", () => {
  it("has no Role picker in the All players filter bar, even when every row carries a role", () => {
    const { picker, bar, section } = renderTable(small(5, (r, i) => (r.role = (["creator", "scorer", "shooter", "inside", "helper"] as const)[i])));
    expect(picker("Role")).toBeNull();
    expect(squash(bar().textContent)).not.toMatch(ROLE_NAMES);
    expect(squash(section().textContent)).not.toMatch(ROLE_NAMES);
    expect(Object.keys(NO_FILTERS)).not.toContain("role");
  });

  it("has no Role entry in the glossary, and the glossary does not call roles its own measure", () => {
    const doc = parse(renderToStaticMarkup(<AllPlayers />));
    const names = [...doc.querySelectorAll(".glossary dt, .glossary .g-name, dt")].map((el) => squash(el.textContent));
    expect(names).not.toContain("Role");
    expect(squash(doc.body.textContent)).not.toMatch(ROLE_NAMES);
    expect(GLOSSARY_OWN).not.toMatch(/role/i);
  });

  it("has no role card on the player page of a ranked player", async () => {
    expect(JSON.parse(readFileSync(path.join(SAMPLE, "players", "moses-wright.json"), "utf8")).role_profile.ranked).toBe(true);
    const doc = parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug: "moses-wright" }) })));
    expect(doc.querySelector('[data-fold-id="pl-role"]')).toBeNull();
    expect(doc.querySelector(".pl-role, .role-chips, .tag-role")).toBeNull();
    const text = squash(doc.body.textContent);
    expect(text).not.toContain("what he does on court");
    expect(text).not.toMatch(/Inside scorer|Go-to scorer|Shot blocker|Defensive rebounder|Ball thief/);
  });

  it("has no Player roles explanation on the About page", () => {
    const main = parse(layoutHtml(<AboutRoute />)).querySelector("main")!;
    expect([...main.querySelectorAll("[data-formula] h3")].map((h) => squash(h.textContent))).not.toContain("Player roles");
    expect(squash(main.textContent)).not.toMatch(/Go-to scorer|Inside scorer|Role player/);
  });

  it("has no page source that names a role", () => {
    function sources(dir: string): string[] {
      return readdirSync(dir).flatMap((name) => {
        const file = path.join(dir, name);
        return statSync(file).isDirectory() ? sources(file) : /\.(tsx?|css)$/.test(name) ? [file] : [];
      });
    }
    const root = path.resolve(__dirname, "..");
    const said = ["app", "components", "lib"]
      .flatMap((dir) => sources(path.join(root, dir)))
      .filter((file) => /Go-to scorer|Inside scorer|Role player|pl-role|tag-role|role-chips|PlayerRole|roleCardProps/.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(root, file));
    expect(said).toEqual([]);
  });
});
