import { fireEvent, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import FoldPage from "@/components/FoldPage";
import ProjectionsPage from "@/components/ProjectionsPage";
import { projectionsPageProps, type ProjectionsPageProps } from "@/lib/projections";
import type { ProjectionEntry, ProjectionReason, ProjectionRound, SiteData } from "@/lib/site-data";
import { image, text } from "./club-helpers";
import { fakeMedia } from "./fold-helpers";
import { lockFor } from "./member-helpers";
import { sampleData, type SampleData } from "./standings-helpers";

export { text };

/** Sample players by league code: name, club (shown abbreviation), position letter and credits in the sample. */
export const VEZENKOV = "003469"; // Sasha Vezenkov, OLY, F, 20.1
export const HIFI = "012640"; // Nadir Hifi, PBB, G, 16.8
export const DIARRA = "014108"; // Aliou Diarra, VIR, C, 12.9
export const WRIGHT = "012878"; // Moses Wright, MIL, C, 15.5
export const BRYANT = "009846"; // Elijah Bryant, HTA, G, 17.4
export const VALANCIUNAS = "000898"; // Jonas Valanciunas, ZAL, C, 16.6
export const PUNTER = "009862"; // Kevin Punter, BAR, G, 13.2
export const FOURNIER = "013380"; // Evan Fournier, OLY, G, 10.4
export const MALEDON = "007027"; // Theo Maledon, RMB, G, 13.8

/** A round with a number; opponent is a league club code. */
export const pts = (round: number, opponent: string, home: boolean, points: number, difficulty: number | null = 2): ProjectionRound => ({
  round,
  opponent,
  home,
  difficulty,
  points,
  minutes: 25,
  reason: null,
});

/** A round without a number, for `reason`; a round with no game has no opponent. */
export function blank(round: number, reason: Exclude<ProjectionReason, null>, opponent = "BAR", home = true): ProjectionRound {
  const game = reason !== "no_game";
  return { round, opponent: game ? opponent : null, home: game ? home : null, difficulty: game ? 3 : null, points: null, minutes: null, reason };
}

/** A projection entry whose total and count follow its rounds, as the export writes them. */
export function entry(code: string, rounds: ProjectionRound[], extra: Partial<ProjectionEntry> = {}): ProjectionEntry {
  const numbers = rounds.flatMap((r) => (r.points === null ? [] : [r.points]));
  return {
    code,
    status: "available",
    last5_points: 20,
    last5_minutes: 28,
    total: numbers.length ? Math.round(numbers.reduce((a, b) => a + b, 0) * 10) / 10 : null,
    rounds_with_number: numbers.length,
    rounds,
    ...extra,
  };
}

/** Replaces member/projections.json with these rounds and entries. */
export const projections = (rounds: number[], players: ProjectionEntry[]) => (d: SampleData) => {
  d.projections = { season: d.meta.season, rounds, players };
};

/** Sets a player's credits in all-players.json. */
export const price = (code: string, credits: number | null) => (d: SampleData) => {
  d.allPlayers.players.find((p) => p.code === code)!.credits = credits;
};

/** Renames a player in players.json. */
export const rename = (code: string, name: string) => (d: SampleData) => {
  d.players.find((p) => p.code === code)!.name = name;
};

/** The page's props from the sample data, with every edit applied to a copy. */
export function projectionsProps(...edits: ((data: SampleData) => void)[]): ProjectionsPageProps {
  const data = sampleData((d) => edits.forEach((e) => e(d)));
  return projectionsPageProps(data, data.projections, image);
}

/** The page handed its numbers, as a visitor who may see them gets it. */
const page = (props: ProjectionsPageProps) => <ProjectionsPage lock={lockFor("projections", "/projections/")} intro={props.intro} data={props} />;

/** The page `width` pixels wide (desktop unless said), with helpers to read and drive it. */
export function renderProjections({ width = 1280, props = projectionsProps() }: { width?: number; props?: ProjectionsPageProps } = {}) {
  window.localStorage.clear();
  const media = fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="projections" className="stack projections">
      {page(props)}
    </FoldPage>,
  );
  const $ = (selector: string) => view.container.querySelector(selector) as HTMLElement | null;
  const $$ = (selector: string) => [...view.container.querySelectorAll(selector)] as HTMLElement[];
  const headers = () => $$("#proj-table thead th").map((th) => text(th));
  const header = (label: string) => $$("#proj-table thead th").find((th) => text(th) === label)!;
  const rows = () => $$("#proj-table tbody tr").filter((r) => !r.hidden);
  const names = () => rows().map((r) => text(r.querySelector("td:first-child a")));
  const row = (name: string) => rows().find((r) => text(r.querySelector("td:first-child a")) === name)!;
  const cell = (name: string, label: string) => row(name).children[headers().indexOf(label)] as HTMLElement;
  const sortBy = (label: string) => fireEvent.click(header(label));
  const choose = (id: string, value: string) => fireEvent.change($(`#${id}`)!, { target: { value } });
  const picks = () => $$("#pj-picks .pick");
  return { ...view, media, $, $$, headers, header, rows, names, row, cell, sortBy, choose, picks };
}

/** The page as built, before any script runs. */
export function builtProjections(props: ProjectionsPageProps = projectionsProps()): Document {
  const html = renderToStaticMarkup(
    <FoldPage kind="projections" className="stack projections">
      {page(props)}
    </FoldPage>,
  );
  return new DOMParser().parseFromString(html, "text/html");
}
