import { render } from "@testing-library/react";
import FoldPage from "@/components/FoldPage";
import RoundPreviewPage from "@/components/RoundPreviewPage";
import { roundPreviewPageProps, type RoundPreviewPageProps } from "@/lib/round-preview-page";
import { fakeMedia } from "./fold-helpers";
import { lockFor } from "./member-helpers";
import { sampleData, type SampleData } from "./standings-helpers";
import { roundInProgress } from "./status-fixtures";

/** The page's props from the sample data; a crest_file is served at "/<file>". */
export function props(edit?: (data: SampleData) => void): RoundPreviewPageProps {
  const data = sampleData(edit);
  return roundPreviewPageProps(data, (file) => (file === null ? null : `/${file}`), data.roundPicks);
}

/** The "For players" lock as /round-preview/ draws it. */
export const PICKS_LOCK = lockFor("round-picks", "/round-preview/");

/** No preview round: the season's last round has started. */
export const noRound = (d: SampleData) => {
  d.roundPreview = { round: null, games: [], difficulty: [], key_games: [], absences: [] };
  d.roundPicks = { round: null, difficulty: [], defence: [], value: [] };
};

/** Round 15 in progress (see `roundInProgress`): the preview holds only its three games still to play. */
export const previewInProgress = (d: SampleData) => {
  roundInProgress(d);
  const left = ["E2026-146", "E2026-147", "E2026-150"].map((id) => d.games.find((g) => g.id === id)!);
  d.roundPreview = {
    round: 15,
    games: left.map((g) => ({ id: g.id, home: g.home, away: g.away, date: g.date, arena: null, city: null })),
    difficulty: [],
    key_games: [],
    absences: [],
  };
  d.roundPicks = { round: 15, difficulty: [], defence: [], value: [] };
};

/** The page at `width` pixels wide (desktop unless said), inside the round pages' FoldPage. */
export function renderPage(p: RoundPreviewPageProps = props(), width = 1280) {
  const media = fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="round" foldAll>
      <RoundPreviewPage {...p} picksLock={PICKS_LOCK} />
    </FoldPage>,
  );
  const q = (sel: string) => view.container.querySelector(sel) as HTMLElement | null;
  const games = () => q('[data-fold-id="pv-games"]');
  const difficulty = () => q('[data-fold-id="pv-difficulty"]');
  const gameRows = () => [...view.container.querySelectorAll<HTMLAnchorElement>('[data-fold-id="pv-games"] a.gm')];
  const tableRows = () => [...view.container.querySelectorAll<HTMLTableRowElement>("#difficulty-table tbody tr")];
  const heading = (label: string) =>
    [...view.container.querySelectorAll<HTMLTableCellElement>("#difficulty-table th")].find((th) => th.textContent === label)!;
  return { ...view, media, q, games, difficulty, gameRows, tableRows, heading };
}
