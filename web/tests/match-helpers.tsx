import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import MatchPage from "@/components/MatchPage";
import { readBoxScore } from "@/lib/box-scores";
import { matchPageProps, type MatchPageProps } from "@/lib/match-page";
import type { BoxScoreFile } from "@/lib/site-data";
import { image } from "./club-helpers";
import { fakeMedia } from "./fold-helpers";
import { lockFor } from "./member-helpers";
import { SAMPLE, sampleData, type SampleData } from "./standings-helpers";

export { text } from "./club-helpers";

/** The "Game projection" lock as a match page draws it. */
export const PROJECTION_LOCK = lockFor("game-projection", "/match/E2026-150/");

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
export function matchProps(id = SCHEDULED, edit?: (data: SampleData) => void, editBox?: (box: BoxScoreFile) => void): MatchPageProps {
  const box = (gid: string) => {
    const found = readBoxScore(gid, SAMPLE);
    if (found !== null) editBox?.(found);
    return found;
  };
  const data = sampleData(edit);
  const props = matchPageProps(data, id, image, box, data.gameProjections);
  if (props === null) throw new Error(`no game ${id} in the sample`);
  return props;
}

/** The page after it has loaded, at `width` pixels wide (desktop unless said). */
export function renderMatch(props: MatchPageProps = matchProps(), width = 1280) {
  const media = fakeMedia({ width, reduce: true });
  const view = render(<MatchPage {...props} projectionLock={PROJECTION_LOCK} />);
  const section = (id: string) => view.container.querySelector(`[data-fold-id="${id}"]`) as HTMLElement | null;
  const head = () => view.container.querySelector("section.mhead") as HTMLElement;
  return { ...view, media, section, head };
}

/** The built page, before any script runs. */
export function builtMatch(props: MatchPageProps = matchProps()): Document {
  return new DOMParser().parseFromString(renderToStaticMarkup(<MatchPage {...props} projectionLock={PROJECTION_LOCK} />), "text/html");
}
