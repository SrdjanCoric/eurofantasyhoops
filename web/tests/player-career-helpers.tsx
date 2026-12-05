import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import FoldPage from "@/components/FoldPage";
import type { Club } from "@/lib/site-data";

export const CLUBS: Club[] = [
  { code: "MIL", fantasy_code: "MIL", name: "EA7 Emporio Armani Milan", short_name: "Milan", country: "Italy", crest_file: "images/clubs/mil.png" },
  { code: "ZAL", fantasy_code: "ZAL", name: "Zalgiris Kaunas", short_name: "Zalgiris", country: "Lithuania", crest_file: null },
  { code: "OLY", fantasy_code: "OLY", name: "Olympiacos Piraeus", short_name: "Olympiacos", country: "Greece", crest_file: "images/clubs/oly.png" },
  { code: "MAD", fantasy_code: "RMB", name: "Real Madrid", short_name: "Real Madrid", country: "Spain", crest_file: null },
];
export const image = (file: string | null) => (file === null ? null : `/${file}`);

/** The card's section, rendered alone on a player page's fold context. */
export function card(node: ReactNode) {
  const { container } = render(<FoldPage kind="player">{node}</FoldPage>);
  return container.querySelector("section")!;
}
