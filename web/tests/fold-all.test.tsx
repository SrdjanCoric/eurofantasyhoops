import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/(site)/page";
import CollapsibleSection from "@/components/CollapsibleSection";
import FoldPage from "@/components/FoldPage";
import { fakeMedia } from "./fold-helpers";

function Page({ sections = true, backlink = false }: { sections?: boolean; backlink?: boolean }) {
  return (
    <FoldPage kind="club" foldAll backlink={backlink ? <a className="backlink" href="/">← Back to standings</a> : undefined}>
      {sections && (
        <>
          <CollapsibleSection id="cl-upcoming" starts="open" className="card" title="Upcoming">
            <p>Maccabi at home</p>
          </CollapsibleSection>
          <CollapsibleSection id="cl-form" starts="closed" className="card" title="Form">
            <p id="form-note">1 win, 9 losses</p>
          </CollapsibleSection>
        </>
      )}
    </FoldPage>
  );
}

const foldAll = () => screen.queryByRole("button", { name: /Expand all|Collapse all/ });
const upcoming = () => screen.getByRole("button", { name: /Upcoming/ });
const form = () => screen.getByRole("button", { name: /Form/ });

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Expand all / Collapse all", () => {
  it("shows on a phone, says 'Expand all' while any section is closed, and opens and stores every section", () => {
    fakeMedia({ width: 390 });
    render(<Page />);
    expect(foldAll()).toHaveTextContent("Expand all");
    expect(foldAll()).toHaveClass("foldall-btn");
    fireEvent.click(foldAll()!);
    expect(upcoming()).toHaveAttribute("aria-expanded", "true");
    expect(form()).toHaveAttribute("aria-expanded", "true");
    expect(localStorage.getItem("efh-fold:club:cl-upcoming")).toBe("1");
    expect(localStorage.getItem("efh-fold:club:cl-form")).toBe("1");
    expect(foldAll()).toHaveTextContent("Collapse all");

    fireEvent.click(foldAll()!);
    expect(upcoming()).toHaveAttribute("aria-expanded", "false");
    expect(form()).toHaveAttribute("aria-expanded", "false");
    expect(localStorage.getItem("efh-fold:club:cl-upcoming")).toBe("0");
    expect(localStorage.getItem("efh-fold:club:cl-form")).toBe("0");
    expect(foldAll()).toHaveTextContent("Expand all");
  });

  it("keeps its text in step when sections open and close one by one", () => {
    fakeMedia({ width: 390 });
    render(<Page />);
    fireEvent.click(form());
    expect(foldAll()).toHaveTextContent("Collapse all");
    fireEvent.click(upcoming());
    expect(foldAll()).toHaveTextContent("Expand all");
  });

  it("is not shown above 720px, and appears when the width crosses to a phone", () => {
    const media = fakeMedia({ width: 1200 });
    render(<Page />);
    expect(foldAll()).toBeNull();
    expect(document.querySelector(".foldall")).toBeNull();
    media.setWidth(390);
    expect(foldAll()).toHaveTextContent("Expand all");
    media.setWidth(1200);
    expect(foldAll()).toBeNull();
  });

  it("is not shown on a page with no collapsible section", () => {
    fakeMedia({ width: 390 });
    render(<Page sections={false} />);
    expect(foldAll()).toBeNull();
    expect(document.querySelector("main")).toHaveAttribute("data-fold-all");
  });

  it("sits at the top of the main content, or beside the back link when the page starts with one", () => {
    fakeMedia({ width: 390 });
    const { unmount } = render(<Page />);
    const main = document.querySelector("main")!;
    expect(main.firstElementChild).toHaveClass("foldall");
    expect(main.firstElementChild).not.toHaveClass("beside");
    expect(main.firstElementChild).toContainElement(foldAll());
    unmount();

    render(<Page backlink />);
    const main2 = document.querySelector("main")!;
    expect(main2.children[0]).toHaveClass("backlink");
    expect(main2.children[1]).toHaveClass("foldall", "beside");
  });

  it("is left out of a page that does not opt in", () => {
    fakeMedia({ width: 390 });
    render(
      <FoldPage kind="injuries">
        <CollapsibleSection id="inj-about" starts="closed" className="card" title="About">
          <p>Sources</p>
        </CollapsibleSection>
      </FoldPage>,
    );
    expect(document.querySelector("main")).not.toHaveAttribute("data-fold-all");
    expect(foldAll()).toBeNull();
  });
});

describe("the dashboard", () => {
  it("opts in: its main element carries data-fold-all in the built HTML", () => {
    expect(renderToStaticMarkup(<Home />)).toMatch(/<main id="main" class="stack" data-fold-all="">/);
  });
});

describe("a link to a #target on a phone", () => {
  function scrolled() {
    const spy = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { value: spy, configurable: true, writable: true });
    return spy;
  }
  afterEach(() => {
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    history.replaceState(null, "", "/");
  });

  it("scrolls to the target again once the cards have folded, so the page shrinking under it does not lose it", async () => {
    history.replaceState(null, "", "/#form-note");
    fakeMedia({ width: 390 });
    const spy = scrolled();
    render(<Page />);
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.instances[0]).toBe(document.getElementById("form-note"));
    expect(form()).toHaveAttribute("aria-expanded", "true");
  });

  it("does not scroll when the address has no #target", async () => {
    fakeMedia({ width: 390 });
    const spy = scrolled();
    render(<Page />);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(spy).not.toHaveBeenCalled();
  });

  it("does not scroll above the phone width, where nothing folds", async () => {
    history.replaceState(null, "", "/#form-note");
    fakeMedia({ width: 1200 });
    const spy = scrolled();
    render(<Page />);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(spy).not.toHaveBeenCalled();
  });
});
