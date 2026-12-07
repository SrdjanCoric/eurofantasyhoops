import { act, fireEvent, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Hint from "@/components/Hint";
import { HINT_DELAY_MS, placeHint } from "@/lib/hint";

const TEXT = "Price in the fantasy game";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(sortable = false) {
  const onHeaderClick = vi.fn();
  const view = render(
    <table>
      <thead>
        <tr>
          <th onClick={onHeaderClick}>
            <Hint text={TEXT} sortable={sortable}>
              Credits
            </Hint>
          </th>
          <th>Other</th>
        </tr>
      </thead>
    </table>,
  );
  const label = view.container.querySelector<HTMLElement>(".hint")!;
  const tip = () => document.getElementById(label.getAttribute("aria-describedby")!);
  const shown = () => tip() !== null && !tip()!.hidden;
  const info = () => view.container.querySelector<HTMLButtonElement>("button.hint-i");
  const other = view.container.querySelectorAll("th")[1];
  return { ...view, label, tip, shown, info, other, onHeaderClick };
}

const tap = (el: Element) => {
  fireEvent.pointerDown(el, { pointerType: "touch" });
  fireEvent.click(el);
};

describe("the shared hint", () => {
  it("marks the label, describes it for screen readers with the hint text, and uses no title", () => {
    const { label, tip, shown, container } = setup();
    expect(label).toHaveTextContent("Credits");
    expect(label).toHaveAttribute("tabindex", "0");
    expect(tip()).toHaveTextContent(TEXT);
    expect(tip()).toHaveAttribute("role", "tooltip");
    expect(label).toHaveAccessibleDescription(TEXT);
    expect(label).toHaveAttribute("data-hint", TEXT);
    expect(shown()).toBe(false);
    expect(container.querySelector("[title]")).toBeNull();
    // The hint text lives outside the label, so the header still reads "Credits" only.
    expect(container.querySelector("th")!.textContent).toBe("Credits");
  });

  it("opens after a short delay while the mouse is over the label, and closes when it leaves", () => {
    const { label, shown } = setup();
    fireEvent.pointerEnter(label, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(HINT_DELAY_MS - 50));
    expect(shown()).toBe(false);
    act(() => vi.advanceTimersByTime(50));
    expect(shown()).toBe(true);
    fireEvent.pointerLeave(label, { pointerType: "mouse" });
    expect(shown()).toBe(false);
  });

  it("does not open when the mouse leaves before the delay is up", () => {
    const { label, shown } = setup();
    fireEvent.pointerEnter(label, { pointerType: "mouse" });
    fireEvent.pointerLeave(label, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(HINT_DELAY_MS * 2));
    expect(shown()).toBe(false);
  });

  it("opens on keyboard focus and closes on Escape or when focus moves on", () => {
    const { label, shown } = setup();
    act(() => label.focus());
    expect(shown()).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(shown()).toBe(false);
    act(() => label.blur());
    act(() => label.focus());
    expect(shown()).toBe(true);
    act(() => label.blur());
    expect(shown()).toBe(false);
  });

  it("stays open when the scroll that follows keyboard focus arrives, but closes on a later scroll", () => {
    const { label, shown } = setup();
    act(() => label.focus());
    fireEvent.scroll(window);
    expect(shown()).toBe(true);
    act(() => vi.advanceTimersByTime(1000));
    fireEvent.scroll(window);
    expect(shown()).toBe(false);
  });

  it("opens on a tap, and closes on a tap anywhere else or a scroll", () => {
    const { label, shown, other, tip } = setup();
    tap(label);
    expect(shown()).toBe(true);
    fireEvent.pointerDown(tip()!, { pointerType: "touch" });
    expect(shown()).toBe(true);
    fireEvent.pointerDown(other, { pointerType: "touch" });
    expect(shown()).toBe(false);
    tap(label);
    expect(shown()).toBe(true);
    fireEvent.scroll(window);
    expect(shown()).toBe(false);
    tap(label);
    tap(label);
    expect(shown()).toBe(false);
  });

  it("has no info button on a plain label", () => {
    expect(setup().info()).toBeNull();
  });

  it("on a sortable header, lets a tap on the label sort and opens the hint from the info button instead", () => {
    const { label, shown, info, onHeaderClick } = setup(true);
    tap(label);
    expect(onHeaderClick).toHaveBeenCalledTimes(1);
    expect(shown()).toBe(false);
    expect(info()).not.toBeNull();
    expect(info()!.textContent).toBe("");
    expect(info()).toHaveAccessibleName("What Credits means");
    expect(info()).toHaveAccessibleDescription(TEXT);
    tap(info()!);
    expect(shown()).toBe(true);
    expect(info()).toHaveAttribute("aria-expanded", "true");
    expect(onHeaderClick).toHaveBeenCalledTimes(1);
    tap(info()!);
    expect(shown()).toBe(false);
  });

  it("on a sortable header, still opens on mouse hover and keyboard focus of the label", () => {
    const { label, shown } = setup(true);
    fireEvent.pointerEnter(label, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(HINT_DELAY_MS));
    expect(shown()).toBe(true);
    fireEvent.pointerLeave(label, { pointerType: "mouse" });
    act(() => label.focus());
    expect(shown()).toBe(true);
  });

  it("does not let a mouse click on the label close a hint the hover opened", () => {
    const { label, shown } = setup();
    fireEvent.pointerEnter(label, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(HINT_DELAY_MS));
    fireEvent.pointerDown(label, { pointerType: "mouse" });
    fireEvent.click(label);
    expect(shown()).toBe(true);
  });
});

describe("the shared hint on a checkbox's label", () => {
  function setupControl() {
    const onChange = vi.fn();
    const view = render(
      <div>
        <label>
          <input type="checkbox" defaultChecked onChange={onChange} />
          <Hint text={TEXT} control>
            Credits
          </Hint>
        </label>
        <p>Elsewhere</p>
      </div>,
    );
    const box = view.container.querySelector<HTMLInputElement>("input")!;
    const label = view.container.querySelector<HTMLElement>(".hint")!;
    const row = view.container.querySelector("label")!;
    const tip = () => document.getElementById(box.getAttribute("aria-describedby")!);
    const shown = () => tip() !== null && !tip()!.hidden;
    const info = () => view.container.querySelector<HTMLButtonElement>("button.hint-i");
    return { ...view, box, label, row, tip, shown, info, onChange, other: view.container.querySelector("p")! };
  }

  it("leaves the keyboard stop and the screen-reader description to the checkbox, which keeps its short name", () => {
    const { box, label, tip } = setupControl();
    expect(label).not.toHaveAttribute("tabindex");
    expect(label).not.toHaveAttribute("aria-describedby");
    expect(label).toHaveAttribute("data-hint", TEXT);
    expect(tip()).toHaveTextContent(TEXT);
    expect(box).toHaveAccessibleName("Credits");
    expect(box).toHaveAccessibleDescription(TEXT);
  });

  it("opens on keyboard focus of the checkbox and closes when focus moves on", () => {
    const { box, shown } = setupControl();
    act(() => box.focus());
    expect(shown()).toBe(true);
    act(() => box.blur());
    expect(shown()).toBe(false);
  });

  it("does not open when a press of the mouse or a tap focuses the checkbox", () => {
    const { box, row, shown } = setupControl();
    fireEvent.pointerDown(box, { pointerType: "mouse" });
    act(() => box.focus());
    expect(shown()).toBe(false);
    act(() => box.blur());
    fireEvent.pointerDown(row, { pointerType: "touch" });
    act(() => box.focus());
    expect(shown()).toBe(false);
  });

  it("opens after the usual delay while the mouse is anywhere over the label row, and closes when it leaves", () => {
    const { row, shown } = setupControl();
    fireEvent.pointerEnter(row, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(HINT_DELAY_MS - 50));
    expect(shown()).toBe(false);
    act(() => vi.advanceTimersByTime(50));
    expect(shown()).toBe(true);
    fireEvent.pointerLeave(row, { pointerType: "mouse" });
    expect(shown()).toBe(false);
  });

  it("keeps a hint the hover opened while the checkbox is clicked", () => {
    const { row, box, shown } = setupControl();
    fireEvent.pointerEnter(row, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(HINT_DELAY_MS));
    fireEvent.pointerDown(box, { pointerType: "mouse" });
    fireEvent.click(box);
    expect(shown()).toBe(true);
    expect(box.checked).toBe(false);
  });

  it("lets a tap on the label text tick the checkbox, and opens from the info button without ticking it", () => {
    const { label, box, info, shown, other } = setupControl();
    tap(label);
    expect(box.checked).toBe(false);
    expect(shown()).toBe(false);
    expect(info()).not.toBeNull();
    expect(info()).toHaveAttribute("aria-hidden", "true");
    expect(info()).toHaveAttribute("tabindex", "-1");
    tap(info()!);
    expect(shown()).toBe(true);
    expect(box.checked).toBe(false);
    fireEvent.pointerDown(other, { pointerType: "touch" });
    expect(shown()).toBe(false);
  });
});

it("shows a label with no explanation as plain text", () => {
  const { container } = render(
    <p>
      <Hint text={undefined}>Player</Hint>
    </p>,
  );
  expect(container.innerHTML).toBe("<p>Player</p>");
});

it("opens inside a modal dialog that holds the label, so the dialog does not cover it", () => {
  const { container } = render(
    <dialog open>
      <Hint text={TEXT}>Credits</Hint>
    </dialog>,
  );
  const label = container.querySelector(".hint")!;
  const tip = document.getElementById(label.getAttribute("aria-describedby")!)!;
  expect(tip.parentElement).toBe(container.querySelector("dialog"));
});

it("carries its text on the label in the built page, where the hint layer does not exist yet", () => {
  const html = renderToStaticMarkup(<Hint text={TEXT}>Credits</Hint>);
  const label = new DOMParser().parseFromString(html, "text/html").querySelector(".hint")!;
  expect(label.getAttribute("data-hint")).toBe(TEXT);
  expect(label.textContent).toBe("Credits");
  expect(label.hasAttribute("title")).toBe(false);
});

describe("how the hint looks (site.css)", () => {
  const css = readFileSync(path.resolve(__dirname, "../app/site.css"), "utf8");
  const rule = (selector: string) => new RegExp(`(^|\\n|\\})${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`).exec(css)?.[2] ?? null;

  it("marks a label with a subtle dotted underline", () => {
    expect(rule(".hint")).toMatch(/text-decoration:underline dotted/);
  });

  it("draws the hint like the site's cards, in theme colours that follow light and dark", () => {
    const tip = rule(".hint-tip")!;
    expect(tip).toMatch(/position:fixed/);
    expect(tip).toMatch(/background:var\(--card\)/);
    expect(tip).toMatch(/color:var\(--ink\)/);
    expect(tip).toMatch(/box-shadow:var\(--sh-card\)/);
    expect(tip).toMatch(/border-radius:/);
    expect(tip).not.toMatch(/#[0-9a-f]{3,8}/i);
  });

  it("shows the info button only where there is no mouse to hover with", () => {
    expect(rule(".hint-i")).toMatch(/display:none/);
    expect(css).toMatch(/@media \(hover:none\)\{[^@]*\.hint-i\{display:inline-grid/);
  });
});

describe("where the hint sits", () => {
  const viewport = 390;
  const tip = { width: 200, height: 60 };

  it("sits above the label, centred on it, when there is room", () => {
    const at = placeHint({ top: 300, bottom: 320, left: 100, right: 160 }, tip, viewport);
    expect(at.side).toBe("above");
    expect(at.top).toBe(300 - 8 - 60);
    expect(at.left).toBe(130 - 100);
  });

  it("drops below the label when there is no room above", () => {
    const at = placeHint({ top: 40, bottom: 60, left: 100, right: 160 }, tip, viewport);
    expect(at.side).toBe("below");
    expect(at.top).toBe(60 + 8);
  });

  it("stays inside the screen at both edges", () => {
    expect(placeHint({ top: 300, bottom: 320, left: 0, right: 30 }, tip, viewport).left).toBe(8);
    expect(placeHint({ top: 300, bottom: 320, left: 360, right: 390 }, tip, viewport).left).toBe(390 - 8 - 200);
  });
});
