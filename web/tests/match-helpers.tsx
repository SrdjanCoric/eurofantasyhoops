import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import MatchPage from "@/components/MatchPage";
import { matchPageProps, type MatchPageProps } from "@/lib/match-page";
import type { SiteData } from "@/lib/site-data";
import { image } from "./club-helpers";
import { fakeMedia } from "./fold-helpers";
import { sampleData } from "./standings-helpers";

export { text } from "./club-helpers";

/** Round 15, Olympiacos v ASVEL: not played in the sample, the next game of both clubs. */
export const SCHEDULED = "E2026-150";
/** Round 15, Virtus 83 Partizan 89. */
export const FINAL = "E2026-149";
/** Round 16, Hapoel v ASVEL: Hapoel's next game, not ASVEL's. */
export const HALF = "E2026-151";

/** The match page's props for game `id` from the sample data, with `edit` applied to a copy. */
export function matchProps(id = SCHEDULED, edit?: (data: SiteData) => void): MatchPageProps {
  const props = matchPageProps(sampleData(edit), id, image);
  if (props === null) throw new Error(`no game ${id} in the sample`);
  return props;
}

/** The page after it has loaded, at `width` pixels wide (desktop unless said). */
export function renderMatch(props: MatchPageProps = matchProps(), width = 1280) {
  const media = fakeMedia({ width, reduce: true });
  const view = render(<MatchPage {...props} />);
  const section = (id: string) => view.container.querySelector(`[data-fold-id="${id}"]`) as HTMLElement | null;
  const head = () => view.container.querySelector("section.mhead") as HTMLElement;
  return { ...view, media, section, head };
}

/** The built page, before any script runs. */
export function builtMatch(props: MatchPageProps = matchProps()): Document {
  return new DOMParser().parseFromString(renderToStaticMarkup(<MatchPage {...props} />), "text/html");
}
