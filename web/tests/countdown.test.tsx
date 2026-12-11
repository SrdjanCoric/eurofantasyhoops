import { act, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import Countdown from "@/components/Countdown";
import { countdownParts } from "@/lib/fixtures";

const NOW = Date.parse("2026-12-10T15:24:00Z");
const later = (seconds: number) => new Date(NOW + seconds * 1000).toISOString().replace(".000Z", "Z");

afterEach(() => vi.useRealTimers());

function shown(target: string) {
  vi.useFakeTimers({ now: NOW });
  const { container } = render(<Countdown target={target} />);
  const value = () => container.querySelector(".v") as HTMLElement;
  const tick = (seconds = 1) => act(() => vi.advanceTimersByTime(seconds * 1000));
  return { value, tick };
}

describe("the countdown to the next round", () => {
  it("shows hours, minutes and seconds, two digits each, seconds in the small style", () => {
    const { value } = shown(later(2 * 3600 + 21 * 60 + 17));
    expect(value()).toHaveTextContent(/^02:21:17$/);
    expect(value().querySelector("small")).toHaveTextContent(/^:17$/);
  });

  it("counts down every second from the visitor's clock", () => {
    const { value, tick } = shown(later(2 * 3600 + 21 * 60 + 17));
    tick();
    expect(value()).toHaveTextContent(/^02:21:16$/);
    tick(17);
    expect(value()).toHaveTextContent(/^02:20:59$/);
  });

  it("follows the clock rather than counting ticks", () => {
    const { value, tick } = shown(later(3600));
    // The visitor's clock jumps (a sleeping laptop wakes up): the next tick reads the clock again.
    act(() => vi.setSystemTime(NOW + 1800 * 1000));
    tick();
    expect(value()).toHaveTextContent(/^00:29:59$/);
  });

  it("shows days, then hours, minutes and seconds once a day or more is left, the seconds ticking", () => {
    const { value, tick } = shown(later(117 * 3600 + 55 * 60 + 38));
    expect(value()).toHaveTextContent(/^4d 21:55:38$/);
    expect(value().querySelector("small")).toHaveTextContent(/^:38$/);
    tick();
    expect(value()).toHaveTextContent(/^4d 21:55:37$/);
  });

  it("switches to hours, minutes and seconds when the last day starts", () => {
    const { value, tick } = shown(later(24 * 3600 + 1));
    expect(value()).toHaveTextContent(/^1d 00:00:01$/);
    tick();
    expect(value()).toHaveTextContent(/^1d 00:00:00$/);
    tick();
    expect(value()).toHaveTextContent(/^23:59:59$/);
  });

  it("says Game on once the tip-off arrives, and stays there", () => {
    const { value, tick } = shown(later(2));
    tick();
    expect(value()).toHaveTextContent(/^00:00:01$/);
    tick();
    expect(value()).toHaveTextContent(/^Game on$/);
    expect(value().querySelector("small")).toBeNull();
    tick(30);
    expect(value()).toHaveTextContent(/^Game on$/);
  });

  it("says Game on straight away when the tip-off has already passed", () => {
    const { value } = shown(later(-3600));
    expect(value()).toHaveTextContent(/^Game on$/);
  });

  it("shows --:--:-- in the built page, before any script runs", () => {
    const html = renderToStaticMarkup(<Countdown target={later(3600)} />);
    expect(html).toContain("--:--:--");
    expect(html).not.toMatch(/\d\d:\d\d/);
  });

  it.each([
    [0, "00:00", ":00"],
    [-5000, "00:00", ":00"],
    [59_999, "00:00", ":59"],
    [(23 * 3600 + 59 * 60 + 59) * 1000 + 999, "23:59", ":59"],
    [24 * 3600 * 1000, "1d 00:00", ":00"],
    [(117 * 3600 + 55 * 60 + 38) * 1000, "4d 21:55", ":38"],
    [(30 * 24 * 3600 + 59) * 1000, "30d 00:00", ":59"],
  ])("formats %i ms as %s%s", (ms, hm, s) => {
    expect(countdownParts(ms)).toEqual({ hm, s });
  });
});
