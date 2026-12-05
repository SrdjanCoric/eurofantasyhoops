import { render, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import ClubPage from "@/components/ClubPage";
import { clubPageProps, type ClubPageProps } from "@/lib/club-page";
import type { SiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { sampleData } from "./standings-helpers";

/** A file named by the data is served at "/<file>". */
export const image = (file: string | null) => (file === null ? null : `/${file}`);

/** The club page's props for `code` from the sample data, with `edit` applied to a copy. */
export function clubProps(code = "BAS", edit?: (data: SiteData) => void): ClubPageProps {
  const props = clubPageProps(sampleData(edit), code, image);
  if (props === null) throw new Error(`no club ${code} in the sample`);
  return props;
}

/** The page after it has loaded, at `width` pixels wide (desktop unless said). */
export function renderClub(props: ClubPageProps = clubProps(), width = 1280) {
  const media = fakeMedia({ width, reduce: true });
  const view = render(<ClubPage {...props} />);
  const section = (id: string) => view.container.querySelector(`[data-fold-id="${id}"]`) as HTMLElement;
  return { ...view, media, section, band: () => view.container.querySelector("section.phero.cband") as HTMLElement, within };
}

/** The built page, before any script runs. */
export function builtClub(props: ClubPageProps = clubProps()): Document {
  return new DOMParser().parseFromString(renderToStaticMarkup(<ClubPage {...props} />), "text/html");
}

/** The text a reader hears: placeholder initials are aria-hidden and left out. */
export function text(el: Element | null) {
  const copy = el!.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}
