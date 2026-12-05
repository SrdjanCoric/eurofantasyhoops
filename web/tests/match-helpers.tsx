import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import MatchPage from "@/components/MatchPage";
import { readBoxScore } from "@/lib/box-scores";
import { matchPageProps, type MatchPageProps } from "@/lib/match-page";
import type { BoxScoreFile, SiteData } from "@/lib/site-data";
import { image } from "./club-helpers";
import { fakeMedia } from "./fold-helpers";
import { SAMPLE, sampleData } from "./standings-helpers";

export { text } from "./club-helpers";

/** Round 15, Olympiacos v ASVEL: not played in the sample, the next game of both clubs. */
export const SCHEDULED = "E2026-150";
/** Round 15, Virtus 83 Partizan 89. */
export const FINAL = "E2026-149";
/** Round 16, Hapoel v ASVEL: Hapoel's next game, not ASVEL's. */
export const HALF = "E2026-151";
/** Round 12, Maccabi 95 Olympiacos 97 after one extra period. */
export const OVERTIME = "E2026-113";

/**
 * The match page's props for game `id` from the sample data, with `edit` applied to a copy and
 * `editBox` to a copy of the game's box-score file.
 */
export function matchProps(id = SCHEDULED, edit?: (data: SiteData) => void, editBox?: (box: BoxScoreFile) => void): MatchPageProps {
  const box = (gid: string) => {
    const found = readBoxScore(gid, SAMPLE);
    if (found !== null) editBox?.(found);
    return found;
  };
  const props = matchPageProps(sampleData(edit), id, image, box);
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
