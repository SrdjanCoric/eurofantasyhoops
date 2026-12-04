import { render, within } from "@testing-library/react";
import FoldPage from "@/components/FoldPage";
import AllPlayersTable from "@/components/AllPlayersTable";
import { allPlayersProps, type AllPlayersProps } from "@/lib/all-players";
import type { AllPlayersRow, SiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { sampleData, text } from "./standings-helpers";

/** The table's props from the sample data; a photo_file or crest_file is served at "/<file>". */
export function props(edit?: (data: SiteData) => void): AllPlayersProps {
  return allPlayersProps(sampleData(edit), (file) => (file === null ? null : `/${file}`));
}

/** A row of all-players.json that carries a role. */
export type RowWithRole = AllPlayersRow & { role?: string | null };

/**
 * Only the first `count` rows of the sample, named "P1", "P2", … in file order, with `edit`
 * applied to each row in turn; a small table whose every value the test sets.
 */
export function small(count: number, edit: (row: RowWithRole, i: number, d: SiteData) => void = () => {}) {
  return props((d) => {
    d.allPlayers.players = d.allPlayers.players.slice(0, count);
    d.allPlayers.players.forEach((r, i) => {
      d.players.find((p) => p.code === r.code)!.name = `P${i + 1}`;
      edit(r, i, d);
    });
  });
}

export function renderTable(p: AllPlayersProps = props(), width = 1280) {
  const media = fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="dashboard">
      <AllPlayersTable {...p} />
    </FoldPage>,
  );
  const section = () => view.container.querySelector("#all-players") as HTMLElement;
  const bar = () => section().querySelector("#p-filters") as HTMLElement;
  const table = () => section().querySelector("table") as HTMLTableElement;
  const headers = () => [...table().tHead!.rows[0].cells];
  const header = (label: string) => headers().find((h) => text(h) === label)!;
  const rows = () => [...table().tBodies[0].rows];
  const names = () => rows().map((r) => r.querySelector("td:first-child a")!.textContent);
  const search = () => within(section()).getByRole("searchbox", { name: "Search players by name" }) as HTMLInputElement;
  const picker = (name: string) => within(section()).queryByRole("combobox", { name }) as HTMLSelectElement | null;
  const button = (name: RegExp) => within(section()).queryByRole("button", { name });
  const count = () => text(section().querySelector(".players-head .cs b")!);
  const empty = () => section().querySelector(".empty");
  const more = () => button(/^Show all/);
  return { ...view, media, section, bar, table, headers, header, rows, names, search, picker, button, count, empty, more };
}
