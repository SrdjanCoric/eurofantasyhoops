import { render, within } from "@testing-library/react";
import path from "node:path";
import FoldPage from "@/components/FoldPage";
import StandingsCard from "@/components/StandingsCard";
import { readSiteData, type SiteData } from "@/lib/site-data";
import { standingsCardProps, type StandingsCardProps } from "@/lib/standings";
import { fakeMedia } from "./fold-helpers";
import { readMemberData, type MemberData } from "./member-helpers";

export const SAMPLE = path.resolve("sample-data");

/** The public site data with the member files beside it, as a test hands a locked block its data. */
export type SampleData = SiteData & MemberData;

/** The committed sample data and member files, with `edit` applied to a copy. */
export function sampleData(edit?: (data: SampleData) => void): SampleData {
  const data = { ...structuredClone(readSiteData(SAMPLE)), ...readMemberData(SAMPLE) };
  edit?.(data);
  return data;
}

/** The card's props from the sample data; a club's crest_file is served at "/<file>". */
export function sampleProps(edit?: (data: SiteData) => void): StandingsCardProps {
  return standingsCardProps(sampleData(edit), (file) => (file === null ? null : `/${file}`));
}

/** The standings as they are before the season's first game: every club at zero, A to Z. */
export function beforeTheSeason(data: SiteData) {
  const names = new Map(data.clubs.map((c) => [c.code, c.short_name]));
  const codes = [...names.keys()].sort((a, b) => names.get(a)!.toLowerCase().localeCompare(names.get(b)!.toLowerCase()));
  const venue = codes.map((club, i) => ({ club, position: i + 1, wins: 0, losses: 0, pct: null, form: [] }));
  data.standings = {
    after_round: null,
    tables: {
      all: venue.map((row) => ({
        ...row,
        home_record: { wins: 0, losses: 0 },
        away_record: { wins: 0, losses: 0 },
        points_for_avg: null,
        points_against_avg: null,
        diff_avg: null,
        streak: null,
      })),
      home: venue.map((row) => ({ ...row })),
      away: venue.map((row) => ({ ...row })),
    },
  };
}

/** The text a reader hears: placeholder initials are aria-hidden and left out. */
export function text(el: Element) {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** The card on a page, at `width` pixels wide (desktop unless said). */
export function renderCard(props: StandingsCardProps = sampleProps(), width = 1280) {
  fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="dashboard">
      <StandingsCard {...props} />
    </FoldPage>,
  );
  const { container } = view;
  const section = () => container.querySelector('[data-fold-id="standings-card"]') as HTMLElement;
  const button = (name: string | RegExp) => within(section()).getByRole("button", { name });
  const heading = () => text(section().querySelector("h2")!.querySelector(".st-title")!);
  const tablePanel = () => section().querySelector(".st-table") as HTMLElement;
  const schedulePanel = () => section().querySelector(".st-sched") as HTMLElement;
  const rows = () => [...tablePanel().querySelectorAll<HTMLTableRowElement>("tbody tr")];
  const dialog = () => container.querySelector("dialog") as HTMLDialogElement;
  return { ...view, section, button, heading, tablePanel, schedulePanel, rows, dialog };
}
