import { render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import TipoffTime from "@/components/TipoffTime";
import { formatTipoff } from "@/lib/fixtures";

// The visitor's own time zone for this file: far from Central Europe, so the two cannot agree.
const before = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Asia/Tokyo";
});
afterAll(() => {
  process.env.TZ = before;
});

const WINTER = "2026-12-03T17:30:00Z"; // Thu 18:30 CET, Fri 02:30 in Tokyo
const SUMMER = "2027-04-15T16:30:00Z"; // Thu 18:30 CEST, Fri 01:30 in Tokyo

describe("a tip-off time", () => {
  it("is the short weekday and the 24-hour time in the zone asked for", () => {
    expect(formatTipoff(WINTER, "Europe/Berlin")).toBe("Thu 18:30");
    expect(formatTipoff("2026-12-03T23:05:00Z", "UTC")).toBe("Thu 23:05");
    expect(formatTipoff("2026-12-04T00:05:00Z", "UTC")).toBe("Fri 00:05");
  });

  it("is in Central European time in the built page: CET in winter, CEST in summer", () => {
    expect(renderToStaticMarkup(<TipoffTime date={WINTER} />)).toBe("Thu 18:30");
    expect(renderToStaticMarkup(<TipoffTime date={SUMMER} />)).toBe("Thu 18:30");
  });

  it("is in the visitor's own time zone after the page loads", () => {
    expect(render(<TipoffTime date={WINTER} />).container).toHaveTextContent(/^Fri 02:30$/);
    expect(render(<TipoffTime date={SUMMER} />).container).toHaveTextContent(/^Fri 01:30$/);
  });

  it("prints no zone label", () => {
    expect(renderToStaticMarkup(<TipoffTime date={WINTER} />)).not.toMatch(/CET|CEST|GMT|UTC|\+/);
  });

  it("is TBC when the game has no known tip-off, before and after load", () => {
    expect(renderToStaticMarkup(<TipoffTime date={null} />)).toBe("TBC");
    expect(render(<TipoffTime date={null} />).container).toHaveTextContent(/^TBC$/);
  });
});
