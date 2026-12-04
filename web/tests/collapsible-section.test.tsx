import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CollapsibleSection from "@/components/CollapsibleSection";
import FoldPage from "@/components/FoldPage";
import type { PageKind } from "@/lib/fold";
import { fakeAnimate, fakeMedia } from "./fold-helpers";

const PHONE = 390;
const DESKTOP = 1200;

function Counter() {
  const [n, setN] = useState(0);
  return (
    <button type="button" onClick={() => setN(n + 1)}>
      Pressed {n}
    </button>
  );
}

function Leaders({ kind = "dashboard", starts = "closed", summary = "Rebounds · Kabengele 8.9", children }: {
  kind?: PageKind;
  starts?: "open" | "closed";
  summary?: string;
  children?: ReactNode;
}) {
  return (
    <FoldPage kind={kind}>
      <CollapsibleSection
        id="dash-leaders"
        starts={starts}
        summary={summary}
        className="card"
        headClassName="ch tight"
        titleClassName="ct"
        title={
          <>
            Season leaders <a href="/round/14/">R14</a>
          </>
        }
        headExtra={<select aria-label="Statistic" defaultValue="reb"><option value="pir">PIR</option><option value="reb">Rebounds</option></select>}
      >
        <p>Kabengele 8.9</p>
        <Counter />
        {children}
      </CollapsibleSection>
    </FoldPage>
  );
}

const section = () => document.querySelector<HTMLElement>("[data-fold-id='dash-leaders']")!;
const body = () => document.getElementById("dash-leaders-body");
const toggle = () => screen.getByRole("button", { name: /Season leaders/ });

function breakStorage() {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("storage blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("storage blocked");
  });
}

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, "", "/");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a collapsible section on a phone", () => {
  beforeEach(() => fakeMedia({ width: PHONE }));

  it("turns the title into a button with a chevron that announces its state and the body it controls", () => {
    render(<Leaders />);
    const btn = toggle();
    expect(btn).toHaveAttribute("type", "button");
    expect(btn).toHaveClass("fold-tg");
    expect(btn).toHaveAttribute("aria-expanded", "false");
    expect(btn).toHaveAttribute("aria-controls", "dash-leaders-body");
    expect(body()).toHaveClass("fold-body");
    expect(btn.querySelector("svg.fold-chev")).toHaveAttribute("aria-hidden", "true");
    expect(btn.closest("h2")).toHaveClass("ct");
    expect(btn.closest(".ch")).toHaveClass("fold-hd");
    expect(section()).toHaveClass("card", "foldsec", "is-shut");
  });

  it("opens and closes the body on press, showing the summary line only while closed", () => {
    render(<Leaders />);
    const sum = section().querySelector(".fold-sum")!;
    expect(body()).not.toBeVisible();
    expect(sum).toHaveTextContent("Rebounds · Kabengele 8.9");
    expect(sum).not.toHaveAttribute("hidden");

    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(body()).toBeVisible();
    expect(screen.getByText("Kabengele 8.9")).toBeVisible();
    expect(section()).not.toHaveClass("is-shut");
    expect(sum).toHaveAttribute("hidden");

    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(body()).not.toBeVisible();
    expect(section()).toHaveClass("is-shut");
    expect(sum).not.toHaveAttribute("hidden");
  });

  it("shows no summary line when the page gives none, and follows a summary the page changes", () => {
    const { rerender } = render(<Leaders summary="" />);
    expect(section().querySelector(".fold-sum")).toHaveAttribute("hidden");
    rerender(<Leaders summary="Points · Wright 19.1" />);
    expect(section().querySelector(".fold-sum")).toHaveTextContent("Points · Wright 19.1");
    expect(section().querySelector(".fold-sum")).not.toHaveAttribute("hidden");
  });

  it("keeps the rest of the header row in the header, and the stylesheet hides it while closed", () => {
    render(<Leaders />);
    const select = screen.getByRole("combobox", { name: "Statistic" });
    expect(select.parentElement).toBe(toggle().closest(".fold-hd"));
    expect(toggle()).not.toContainElement(select);
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    expect(css).toContain(".foldsec.is-shut>.fold-hd>:not(.ct):not(h2):not(h3):not(.fold-tg){display:none}");
  });

  it("keeps a title link's text in the button but not the link", () => {
    render(<Leaders />);
    const btn = toggle();
    expect(btn.querySelector("a")).toBeNull();
    expect(btn.querySelector(".fold-tt .fold-unlink")).toHaveTextContent("R14");
    expect(btn).toHaveTextContent("Season leaders R14");
  });
});

describe("above 720px", () => {
  it("renders exactly as a plain card", () => {
    fakeMedia({ width: DESKTOP });
    render(<Leaders />);
    const sec = section();
    expect(sec.className).toBe("card");
    expect(sec.querySelector("button.fold-tg, svg")).toBeNull();
    // the summary stays for the built HTML; the stylesheet hides it above 720px
    expect(sec.querySelector(".fold-sum")).toHaveClass("fold-sum-pre");
    expect(sec.querySelector(".ch")!.className).toBe("ch tight");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Season leaders R14");
    expect(screen.getByRole("link", { name: "R14" })).toHaveAttribute("href", "/round/14/");
    expect(screen.getByText("Kabengele 8.9")).toBeVisible();
    expect(sec.querySelector(".fold-body")).not.toHaveAttribute("hidden");
    expect(sec.querySelector(".fold-body")).not.toHaveAttribute("id");
  });

  it("switches modes at once when the width crosses 720px, keeping the content and its state", () => {
    const media = fakeMedia({ width: DESKTOP });
    render(<Leaders starts="open" />);
    fireEvent.click(screen.getByRole("button", { name: "Pressed 0" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Statistic" }), { target: { value: "pir" } });
    const para = screen.getByText("Kabengele 8.9");

    media.setWidth(PHONE);
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Kabengele 8.9")).toBe(para);
    expect(screen.getByRole("button", { name: "Pressed 1" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Statistic" })).toHaveValue("pir");

    fireEvent.click(toggle());
    expect(body()).not.toBeVisible();

    media.setWidth(DESKTOP);
    expect(section().className).toBe("card");
    expect(screen.getByText("Kabengele 8.9")).toBe(para);
    expect(para).toBeVisible();
    expect(screen.getByRole("button", { name: "Pressed 1" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "R14" })).toBeInTheDocument();

    media.setWidth(PHONE);
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
  });
});

describe("how a section starts on a phone, and what each press stores", () => {
  beforeEach(() => fakeMedia({ width: PHONE }));

  it("opens when 'open' is stored, even if the page starts it closed", () => {
    localStorage.setItem("efh-fold:dashboard:dash-leaders", "1");
    render(<Leaders starts="closed" />);
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
  });

  it("closes when 'closed' is stored, even if the page starts it open", () => {
    localStorage.setItem("efh-fold:dashboard:dash-leaders", "0");
    render(<Leaders starts="open" />);
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
  });

  it("starts as the page says when nothing is stored", () => {
    const { unmount } = render(<Leaders starts="open" />);
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    unmount();
    render(<Leaders starts="closed" />);
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
  });

  it("starts as the page says when storage cannot be read, and still opens and closes", () => {
    localStorage.setItem("efh-fold:dashboard:dash-leaders", "1");
    breakStorage();
    render(<Leaders starts="closed" />);
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
  });

  it("stores every press under efh-fold:<page kind>:<section id>", () => {
    render(<Leaders starts="closed" />);
    fireEvent.click(toggle());
    expect(localStorage.getItem("efh-fold:dashboard:dash-leaders")).toBe("1");
    fireEvent.click(toggle());
    expect(localStorage.getItem("efh-fold:dashboard:dash-leaders")).toBe("0");
  });

  it("takes the page kind from the page, not from the address", () => {
    history.replaceState(null, "", "/player/moses-wright/");
    localStorage.setItem("efh-fold:club:dash-leaders", "1");
    render(<Leaders kind="match" starts="closed" />);
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle());
    expect(localStorage.getItem("efh-fold:match:dash-leaders")).toBe("1");
    expect(localStorage.getItem("efh-fold:player:dash-leaders")).toBeNull();
  });

  it("refuses to render outside a page that names its kind", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(
        <CollapsibleSection id="x" starts="open" title="X">
          <p>x</p>
        </CollapsibleSection>,
      ),
    ).toThrow(/FoldPage/);
  });
});

describe("motion, redraw and links into a closed section", () => {
  let anim: ReturnType<typeof fakeAnimate>;
  afterEach(() => anim.restore());

  it("animates height and opacity together: about 220 ms to open and 170 ms to close", () => {
    fakeMedia({ width: PHONE });
    anim = fakeAnimate();
    render(<Leaders starts="closed" />);
    fireEvent.click(toggle());
    expect(anim.calls).toHaveLength(1);
    expect(anim.calls[0].el).toBe(body());
    expect(anim.calls[0].options.duration).toBe(220);
    expect(anim.calls[0].frames[0]).toEqual({ height: "0px", opacity: 0 });
    expect(anim.calls[0].frames[1]).toMatchObject({ opacity: 1 });
    expect(body()).toBeVisible();
    anim.calls[0].finish();

    fireEvent.click(toggle());
    expect(anim.calls).toHaveLength(2);
    expect(anim.calls[1].options.duration).toBe(170);
    expect(anim.calls[1].frames[1]).toEqual({ height: "0px", opacity: 0 });
    expect(body()).toBeVisible();
    anim.calls[1].finish();
    expect(body()).not.toBeVisible();
    expect(body()).not.toHaveClass("fold-anim");
  });

  it("opens and closes at once when the system asks for reduced motion", () => {
    fakeMedia({ width: PHONE, reduce: true });
    anim = fakeAnimate();
    render(<Leaders starts="closed" />);
    fireEvent.click(toggle());
    expect(body()).toBeVisible();
    fireEvent.click(toggle());
    expect(body()).not.toBeVisible();
    expect(anim.calls).toHaveLength(0);
  });

  it("asks width-dependent content to redraw when a section opens", () => {
    fakeMedia({ width: PHONE });
    anim = fakeAnimate();
    render(<Leaders starts="closed" />);
    const redraw = vi.fn();
    window.addEventListener("resize", redraw);
    fireEvent.click(toggle());
    expect(redraw).toHaveBeenCalled();
    window.removeEventListener("resize", redraw);
  });

  function Nested() {
    return (
      <FoldPage kind="round">
        <CollapsibleSection id="pv-absences" starts="closed" className="card" title="Absences">
          <CollapsibleSection id="pv-abs-baskonia" starts="closed" titleLevel={3} title="Baskonia">
            <p id="abs-faried">Faried, out</p>
          </CollapsibleSection>
        </CollapsibleSection>
      </FoldPage>
    );
  }
  const outer = () => screen.getByRole("button", { name: /Absences/ });
  const inner = () => screen.getByRole("button", { name: /Baskonia/ });

  it("opens a closed section and every closed section around it, at once, when the address names something inside", () => {
    fakeMedia({ width: PHONE });
    anim = fakeAnimate();
    history.replaceState(null, "", "/round-preview/#abs-faried");
    render(<Nested />);
    expect(outer()).toHaveAttribute("aria-expanded", "true");
    expect(inner()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Faried, out")).toBeVisible();
    expect(anim.calls).toHaveLength(0);
  });

  it("does the same when the address changes while the page is open", () => {
    fakeMedia({ width: PHONE });
    anim = fakeAnimate();
    render(<Nested />);
    expect(outer()).toHaveAttribute("aria-expanded", "false");
    history.replaceState(null, "", "/round-preview/#abs-faried");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(outer()).toHaveAttribute("aria-expanded", "true");
    expect(inner()).toHaveAttribute("aria-expanded", "true");
    expect(anim.calls).toHaveLength(0);
  });
});

describe("sub-sections and nesting", () => {
  beforeEach(() => fakeMedia({ width: PHONE }));

  function Picks() {
    return (
      <FoldPage kind="round">
        <CollapsibleSection id="pv-picks" starts="open" className="card" title="For players">
          <CollapsibleSection id="pv-pick-value" starts="closed" titleLevel={3} summary="Joseph 2.14" title="Value for credits">
            <p>Cory Joseph 2.14</p>
          </CollapsibleSection>
        </CollapsibleSection>
      </FoldPage>
    );
  }

  it("gives a section headed by a sub-heading the sub-section look, with the summary on the title row", () => {
    render(<Picks />);
    const sub = document.querySelector("[data-fold-id='pv-pick-value']")!;
    expect(sub).toHaveClass("foldsec", "fold-sub", "is-shut");
    const head = sub.querySelector("h3")!;
    expect(head).toHaveClass("fold-hd");
    expect(head.parentElement).toBe(sub);
    const sum = head.querySelector(".fold-sum")!;
    expect(sum).toHaveTextContent("Joseph 2.14");
    fireEvent.click(screen.getByRole("button", { name: /Value for credits/ }));
    // the mock-up keeps a sub-section's summary on its title row while open (.fold-sub:not(.is-shut) … display:block)
    expect(sum).not.toHaveAttribute("hidden");
    expect(document.querySelector("[data-fold-id='pv-picks']")).not.toHaveClass("fold-sub");
  });

  it("opens and closes a section nested in another on its own", () => {
    render(<Picks />);
    const outerBtn = screen.getByRole("button", { name: /For players/ });
    const innerBtn = screen.getByRole("button", { name: /Value for credits/ });
    fireEvent.click(innerBtn);
    expect(innerBtn).toHaveAttribute("aria-expanded", "true");
    expect(outerBtn).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(outerBtn);
    expect(outerBtn).toHaveAttribute("aria-expanded", "false");
    expect(innerBtn).toHaveAttribute("aria-expanded", "true");
    expect(localStorage.getItem("efh-fold:round:pv-pick-value")).toBe("1");
    expect(localStorage.getItem("efh-fold:round:pv-picks")).toBe("0");
  });
});

describe("the built HTML", () => {
  it("shows every section open and complete, marked with its start state and id, before any script runs", () => {
    localStorage.setItem("efh-fold:dashboard:dash-leaders", "0");
    const html = renderToStaticMarkup(
      <FoldPage kind="dashboard" foldAll>
        <CollapsibleSection id="dash-leaders" starts="closed" summary="Rebounds · Kabengele 8.9" className="card" title={<>Season leaders <a href="/round/14/">R14</a></>}>
          <p>Kabengele 8.9</p>
        </CollapsibleSection>
        <CollapsibleSection id="inj-card" starts="open" className="card" title="Injury report">
          <p>100 listed</p>
        </CollapsibleSection>
      </FoldPage>,
    );
    expect(html).toMatch(/<main[^>]* data-fold-all=""/);
    expect(html).toMatch(/<section class="card" data-fold="closed" data-fold-id="dash-leaders">/);
    expect(html).toMatch(/<section class="card" data-fold="open" data-fold-id="inj-card">/);
    expect(html).toContain("Kabengele 8.9");
    expect(html).toContain("100 listed");
    expect(html).toContain('<a href="/round/14/">R14</a>');
    expect(html).toContain('<span class="fold-sum fold-sum-pre">Rebounds · Kabengele 8.9</span>');
    expect(html.match(/fold-sum/g)).toHaveLength(2);
    expect(html).not.toMatch(/hidden|<button|is-shut|foldsec|Expand all/);
  });

  it("ports the mock-up's fold rules, and keeps the body wrapper out of the layout above 720px", () => {
    const mock = readFileSync(path.resolve("..", "design", "mockup", "site.css"), "utf8");
    const site = readFileSync(path.resolve("app", "site.css"), "utf8");
    const start = mock.indexOf("/* ---- collapsible sections");
    const block = mock.slice(start, mock.indexOf("\n}", start)).split("\n").slice(1);
    const rules = block.map((l) => l.trim()).filter((l) => l && !l.startsWith("/*"));
    expect(rules.length).toBeGreaterThan(30);
    for (const rule of rules) expect(site, rule).toContain(rule);
    expect(site).toContain("@media (max-width:720px) and (prefers-reduced-motion:reduce){.fold-chev{transition:none}}");
    expect(site).toMatch(/^\.fold-body\{display:contents\}/m);
    expect(site).toContain(".foldsec>.fold-body{display:block}");
  });
});
