import { render } from "@testing-library/react";
import FoldPage from "@/components/FoldPage";
import InjuryPage from "@/components/InjuryPage";
import { injuryPageProps, type InjuryPageProps } from "@/lib/injury-page";
import type { InjuryEntry, InjuryPageRow, SiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { sampleData } from "./standings-helpers";
import { writtenParts } from "./note-parts";

/** The page's props from the sample data; a photo_file or crest_file is served at "/<file>". */
export function props(edit?: (data: SiteData) => void): InjuryPageProps {
  return injuryPageProps(sampleData(edit), (file) => (file === null ? null : `/${file}`));
}

export type Spec = Partial<Omit<InjuryEntry, "player_code">> & Partial<Omit<InjuryPageRow, "player_code">> & { code: string };

/** Replaces the injury list with one entry and one page row per spec, in the given order. */
export function only(...specs: Spec[]) {
  return (d: SiteData) => {
    const players = new Map(d.players.map((p) => [p.code, p]));
    d.injuries.entries = specs.map((s) => ({
      player_code: s.code,
      club: s.club ?? players.get(s.code)!.club,
      status: s.status ?? "out",
      note: s.note ?? "A note.",
      note_parts: s.note_parts ?? writtenParts(s.note ?? "A note.", s.status ?? "out", s.rounds ?? [15]),
      reason: s.reason ?? "none",
      injury_type: s.injury_type ?? null,
      rounds: s.rounds ?? [15],
      source: s.source === undefined ? { name: "BasketNews", url: "https://basketnews.com/report.html", kind: "report" } : s.source,
    }));
    d.injuryPage.rows = specs.map((s) => ({
      player_code: s.code,
      list: s.list ?? "main",
      position: s.position === undefined ? "G" : s.position,
      credits: s.credits === undefined ? 9.75 : s.credits,
      pir: s.pir === undefined ? 11.04 : s.pir,
      return: s.return === undefined ? 18 : s.return,
      return_to: s.return_to === undefined ? null : s.return_to,
      misses: s.misses === undefined ? 2 : s.misses,
      misses_to: s.misses_to === undefined ? null : s.misses_to,
      next_game: s.next_game === undefined ? { game_code: 159, opponent: "PAR", home: false, level: 4 } : s.next_game,
    }));
  };
}

export const KONE = "012879"; // Abdu Kone, BAR (Barcelona), slug abdu-kone
export const ABALDE = "003733"; // Alberto Abalde, MAD (Real Madrid, RMB)

export function renderPage(p: InjuryPageProps = props(), width = 1280) {
  fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="injuries">
      <InjuryPage {...p} />
    </FoldPage>,
  );
  const q = (sel: string) => view.container.querySelector(sel) as HTMLElement | null;
  const mainTable = () => q("#inj-table") as HTMLTableElement | null;
  const extraTable = () => q("#inj-extra-table") as HTMLTableElement | null;
  const playerRows = (t: HTMLTableElement | null) => [...(t?.querySelectorAll<HTMLTableRowElement>("tbody tr[data-row]") ?? [])].filter((r) => !r.hidden);
  const groupRows = (t: HTMLTableElement | null) => [...(t?.querySelectorAll<HTMLTableRowElement>("tbody tr.grp") ?? [])].filter((r) => !r.hidden);
  const cells = (r: HTMLTableRowElement) =>
    [...r.cells].map((c) => {
      const copy = c.cloneNode(true) as HTMLElement;
      copy.querySelectorAll(".card-label").forEach((l) => l.remove());
      return copy.textContent;
    });
  return { ...view, q, mainTable, extraTable, playerRows, groupRows, cells };
}

export const nums = (container: HTMLElement) =>
  [...container.querySelectorAll(".band .nums > div")].map((d) => [d.querySelector("span")!.textContent, d.querySelector("b")!.textContent]);
