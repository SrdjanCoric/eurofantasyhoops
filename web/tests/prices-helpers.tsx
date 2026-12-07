import { fireEvent, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import FoldPage from "@/components/FoldPage";
import PricesPage from "@/components/PricesPage";
import { pricesAsOf, pricesPageProps, type PricesPageProps } from "@/lib/prices";
import type { PriceEntry, PricesData } from "@/lib/site-data";
import { image, text } from "./club-helpers";
import { fakeMedia } from "./fold-helpers";
import { lockFor } from "./member-helpers";
import { sampleData, type SampleData } from "./standings-helpers";

export { text };

/** Sample players by league code, as member/prices.json lists them: risers, then fallers, in order. */
export const DIARRA = "014108"; // Aliou Diarra, VIR (Virtus), Center, 12.9, +0.1 (raw 0.1456), break-even 12.9
export const WRIGHT = "012878"; // Moses Wright, MIL (Milan), Center, 15.5, +0.1 (raw 0.0922), break-even 15.7
export const TUBELIS = "008192"; // Azuolas Tubelis, ZAL, Forward, 13.1, +0.1 (raw 0.0848)
export const FELIZ = "011247"; // Andres Feliz, RMB, Guard, 10.0, +0.1 (raw 0.0840)
export const BRYANT = "009846"; // Elijah Bryant, HTA, Guard, 17.4, +0.1 (raw 0.0734)
export const JONES = "010568"; // Chris Jones, CZV, Guard, 11.5, −0.4 (raw −0.4014), break-even 11.3
export const THEIS = "004132"; // Daniel Theis, MTA, Center, 10.3, −0.4
export const CARR = "012707"; // Marcus Carr, VIR, Guard, 9.4, −0.3
export const MONEKE = "012201"; // Chima Moneke, CZV, Forward, 14.2, −0.2
export const COFFEY = "015153"; // Amir Coffey, HTA, Forward, 9.1, −0.2

/** Changes one player's row of member/prices.json. */
export const player = (code: string, changes: Partial<PriceEntry>) => (d: SampleData) => {
  Object.assign(d.prices.players.find((p) => p.code === code)!, changes);
};

/** Changes top-level fields of member/prices.json. */
export const file = (changes: Partial<PricesData>) => (d: SampleData) => {
  Object.assign(d.prices, changes);
};

/** Renames a player in players.json. */
export const rename = (code: string, name: string, surname = name.split(" ").slice(-1)[0]) => (d: SampleData) => {
  Object.assign(d.players.find((p) => p.code === code)!, { name, surname });
};

/** The page's props from the sample data, with every edit applied to a copy. */
export function pricesProps(...edits: ((data: SampleData) => void)[]): PricesPageProps {
  const data = sampleData((d) => edits.forEach((e) => e(d)));
  return pricesPageProps(data, data.prices, image);
}

/** The sample status.json's "Prices as of" line. */
const AS_OF = pricesAsOf(sampleData().status.prices_as_of);

const page = (props: PricesPageProps) => (
  <FoldPage kind="prices" className="stack prices">
    <PricesPage lock={lockFor("price-radar", "/prices/")} lead={props.lead} asOf={AS_OF} data={props} />
  </FoldPage>
);

/** The page `width` pixels wide (desktop unless said), with helpers to read and drive it. */
export function renderPrices({ width = 1280, props = pricesProps() }: { width?: number; props?: PricesPageProps } = {}) {
  window.localStorage.clear();
  const media = fakeMedia({ width, reduce: true });
  const view = render(page(props));
  const $ = (selector: string) => view.container.querySelector(selector) as HTMLElement | null;
  const $$ = (selector: string) => [...view.container.querySelectorAll(selector)] as HTMLElement[];
  const headers = () => $$("#price-table thead th").map((th) => text(th));
  const header = (label: string) => $$("#price-table thead th").find((th) => text(th) === label)!;
  const rows = () => $$("#price-table tbody tr");
  const names = () => rows().map((r) => text(r.querySelector("td:first-child a")));
  const row = (name: string) => rows().find((r) => text(r.querySelector("td:first-child a")) === name)!;
  const cell = (name: string, label: string) => row(name).children[headers().indexOf(label)] as HTMLElement;
  const sortBy = (label: string) => fireEvent.click(header(label));
  const list = (id: string) => $$(`[data-fold-id="${id}"] .lr`);
  return { ...view, media, $, $$, headers, header, rows, names, row, cell, sortBy, list };
}

/** The page as built, before any script runs. */
export function builtPrices(props: PricesPageProps = pricesProps()): Document {
  return new DOMParser().parseFromString(renderToStaticMarkup(page(props)), "text/html");
}
