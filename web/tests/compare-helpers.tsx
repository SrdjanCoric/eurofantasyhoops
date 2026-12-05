import { fireEvent, render, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import ComparePage from "@/components/ComparePage";
import FoldPage from "@/components/FoldPage";
import { comparePageProps, type ComparePageProps } from "@/lib/compare";
import type { CompareEntry } from "@/lib/site-data";
import { image, text } from "./club-helpers";
import { fakeMedia } from "./fold-helpers";
import { lockFor } from "./member-helpers";
import { sampleData, type SampleData } from "./standings-helpers";

export { text };

/** Sample players (slugs) and their codes. */
export const VEZENKOV = "sasha-vezenkov";
export const WRIGHT = "moses-wright";
export const HIFI = "nadir-hifi";
export const DIARRA = "aliou-diarra";
export const LLULL = "sergio-llull";
export const FOUR = [VEZENKOV, WRIGHT, HIFI, DIARRA];

/** Changes one player's member/compare.json entry, by slug. */
export const editEntry = (slug: string, edit: (entry: CompareEntry) => void) => (data: SampleData) => {
  const code = data.players.find((p) => p.slug === slug)!.code;
  edit(data.compare.players.find((p) => p.code === code)!);
};

/** The page's props from the sample data, with every edit applied to a copy. */
export function compareProps(...edits: ((data: SampleData) => void)[]): ComparePageProps {
  const data = sampleData((d) => edits.forEach((e) => e(d)));
  return comparePageProps(data, data.compare, image);
}

/** The page handed its numbers, as a visitor who may see them gets it. */
const page = (props: ComparePageProps) => <ComparePage lock={lockFor("compare", "/compare/")} data={props} />;

/** The page at /compare/?players=<slugs>, or at `search` when given, `width` pixels wide. */
export function renderCompare({
  players = [] as string[],
  search,
  width = 1280,
  props = compareProps(),
}: { players?: string[]; search?: string; width?: number; props?: ComparePageProps } = {}) {
  window.history.replaceState(null, "", `/compare/${search ?? (players.length ? `?players=${players.join(",")}` : "")}`);
  const media = fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="compare">
      {page(props)}
    </FoldPage>,
  );
  const $ = (selector: string) => view.container.querySelector(selector) as HTMLElement | null;
  const $$ = (selector: string) => [...view.container.querySelectorAll(selector)] as HTMLElement[];
  const slot = (n: number) => $(`#slots [data-slot="${n}"]`)!;
  const slotNames = () => [1, 2, 3, 4].map((n) => (slot(n).classList.contains("empty") ? null : text(slot(n).querySelector(".nm a"))));
  const address = () => `${window.location.pathname}${window.location.search}`;
  const addBox = () => $("#compare-add") as HTMLInputElement;
  const options = () => $$('[role="option"]');
  const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });
  const pick = (box: HTMLElement, query: string, name: string) => {
    type(box, query);
    const option = options().find((o) => text(o.querySelector(".sg-name")) === name);
    if (!option) throw new Error(`no option ${name} for ${query}`);
    fireEvent.click(option);
  };
  const table = () => $("#compare-table");
  const tableRows = () => $$("#compare-table tbody tr");
  const row = (label: string) => tableRows().find((r) => text(r.children[0]) === label)!;
  const cells = (label: string) => [...row(label).children].slice(1).map((c) => text(c));
  const highlighted = (label: string) => [...row(label).children].slice(1).map((c) => c.classList.contains("hi"));
  const section = (id: string) => $(`[data-fold-id="${id}"]`);
  return {
    ...view,
    media,
    $,
    $$,
    slot,
    slotNames,
    address,
    addBox,
    options,
    type,
    pick,
    table,
    tableRows,
    row,
    cells,
    highlighted,
    section,
    within,
  };
}

/** The page as built, before any script runs. */
export function builtCompare(props: ComparePageProps = compareProps()): Document {
  const html = renderToStaticMarkup(
    <FoldPage kind="compare">
      {page(props)}
    </FoldPage>,
  );
  return new DOMParser().parseFromString(html, "text/html");
}
