import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LockedBlock, { AccessTag } from "@/components/LockedBlock";
import type { BlockAccess, Visitor } from "@/lib/access";

const MEMBER: BlockAccess = { level: "member", label: "the shot map" };
const PAID: BlockAccess = { level: "paid", label: "the shot map" };
const PATH = "/player/moses-wright/";
const BACKDROP = { headings: ["Teammate", "Min", null, "R15", "PIR change"] };

function lock(access: BlockAccess, visitor?: Visitor, standalone = false) {
  const { container } = render(<LockedBlock access={access} path={PATH} backdrop={BACKDROP} visitor={visitor} standalone={standalone} />);
  const box = container.querySelector(".locked > .lockmsg > .lockbox")!;
  return {
    root: container.firstElementChild as HTMLElement,
    box,
    heading: box.querySelector("h3")?.textContent,
    line: box.querySelector("p")?.textContent,
    links: [...box.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href"), a.className]),
    backdrop: container.querySelector(".locked > .content") as HTMLElement,
  };
}

describe("the locked block", () => {
  it("asks a signed-out visitor to sign in for a member block, with a link back to this page", () => {
    const l = lock(MEMBER);
    expect(l.root.className).toBe("locked");
    expect(l.heading).toBe("Sign in to see the shot map");
    expect(l.line).toBe("Free account. No payment.");
    expect(l.links).toEqual([["Sign in", "/login/?next=%2Fplayer%2Fmoses-wright%2F", "btn"]]);
  });

  it("tells a signed-out visitor that a paid block needs a paid plan, with the same sign-in link", () => {
    const l = lock(PAID);
    expect(l.heading).toBe("Sign in to see the shot map");
    expect(l.line).toBe("Needs a paid plan.");
    expect(l.links).toEqual([["Sign in", "/login/?next=%2Fplayer%2Fmoses-wright%2F", "btn"]]);
  });

  it("tells a signed-in visitor whose plan does not reach the level that it is not in his plan, with no button", () => {
    for (const visitor of [
      { signedIn: true, plan: "free" },
      { signedIn: true, plan: null },
    ] as Visitor[]) {
      const l = lock(PAID, visitor);
      expect(l.heading).toBe("Not included in your plan");
      expect(l.line).toBe("The shot map needs a paid plan.");
      expect(l.links).toEqual([]);
      expect(l.box.querySelector("button")).toBeNull();
    }
  });

  it("draws a fixed backdrop of plain-word headings and grey bars, hidden from screen readers and not clickable", () => {
    const { backdrop } = lock(MEMBER);
    expect(backdrop.getAttribute("aria-hidden")).toBe("true");
    expect(backdrop.hasAttribute("inert")).toBe(true);
    const heads = [...backdrop.querySelectorAll("thead th")];
    expect(heads.map((th) => th.textContent)).toEqual(["Teammate", "Min", "", "", "PIR change"]);
    expect(heads.map((th) => th.querySelector(".lk-bar") !== null)).toEqual([false, false, true, true, false]);
    const rows = [...backdrop.querySelectorAll("tbody tr")];
    expect(rows.length).toBeGreaterThanOrEqual(4);
    for (const row of rows) {
      expect([...row.children].every((td) => td.textContent === "" && td.querySelector(".lk-bar"))).toBe(true);
    }
    expect(backdrop.textContent).not.toMatch(/\d/);
    expect(backdrop.querySelector("a, img, button, input, select")).toBeNull();
  });

  it("carries the access marker and draws its backdrop in a card of its own only when it stands for a whole page body", () => {
    const inCard = lock(MEMBER);
    expect(inCard.root.hasAttribute("data-access")).toBe(false);
    expect(inCard.backdrop.querySelector(".card")).toBeNull();
    const alone = lock(MEMBER, undefined, true);
    expect(alone.root.getAttribute("data-access")).toBe("member");
    expect(alone.backdrop.querySelector(":scope > .card.flush > table.lk-fake")).not.toBeNull();
    expect(lock(PAID, undefined, true).root.getAttribute("data-access")).toBe("paid");
  });
});

describe("the tag beside a locked block's heading", () => {
  it("reads Login for a member block and Paid for a paid one", () => {
    const tag = (access: BlockAccess) => render(<AccessTag level={access.level} />).container.firstElementChild!;
    expect(tag(MEMBER).outerHTML).toBe('<span class="tag-small">Login</span>');
    expect(tag(PAID).outerHTML).toBe('<span class="tag-small">Paid</span>');
  });
});
