import { describe, expect, it } from "vitest";
import { sourceHref } from "@/lib/language";

describe("sourceHref", () => {
  it("puts a site path in the page's language", () => {
    expect(sourceHref("/match/E2026-143/", "sr")).toBe("/sr/match/E2026-143/");
    expect(sourceHref("/match/E2026-143/", "en")).toBe("/match/E2026-143/");
  });

  it("leaves an outside address alone", () => {
    expect(sourceHref("https://example.com/a", "sr")).toBe("https://example.com/a");
  });
});
