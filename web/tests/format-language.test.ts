import { describe, expect, it } from "vitest";
import { formatClock, formatDate, formatDay, formatTipoff, formatWeekday, oneDecimal, roundLabel } from "@/lib/fixtures";
import {
  LANGS,
  MISSING,
  clockText,
  dateText,
  dayText,
  decimalText,
  longDateText,
  monthName,
  percentText,
  signedText,
  timeAgoText,
  tipoffText,
  weekdayName,
  weekdayText,
  wholeText,
} from "@/lib/format-language";
import { timeAgo } from "@/lib/injury-page";
import { numberText } from "@/lib/minus";
import { NEVER_TRANSLATED, dataTerms, keepsTerm } from "@/lib/never-translate";
import { readSiteData } from "@/lib/site-data";

const BERLIN = "Europe/Berlin";
/** Thursday 10 December 2026, 20:30 in Berlin. */
const THU = "2026-12-10T19:30:00Z";
const CYRILLIC = /[Ѐ-ӿ]/;
const GREEK = /[Ͱ-Ͽἀ-῿]/;

describe("number formatting per language", () => {
  it("lists the four languages", () => {
    expect(LANGS).toEqual(["en", "es", "sr", "el"]);
  });

  it("writes English exactly as the site does today", () => {
    for (const value of [12.5, -2.74, -0.04, 0, 7, 123.456, 1234.5]) {
      expect(decimalText(value, 1, "en")).toBe(numberText(value, 1));
      expect(decimalText(value, 2, "en")).toBe(numberText(value, 2));
      expect(wholeText(value, "en")).toBe(numberText(value, 0));
      expect(decimalText(value, 1)).toBe(oneDecimal(value));
    }
    expect(decimalText(1234.5, 1, "en")).toBe("1234.5");
    expect(percentText(45.4, 0, "en")).toBe("45%");
    expect(signedText(1.24, 1, "en")).toBe("+1.2");
    expect(signedText(-1.24, 1, "en")).toBe("−1.2");
    expect(signedText(0.04, 1, "en")).toBe("0.0");
  });

  it("uses a decimal comma in Spanish, Serbian and Greek, with the true minus sign", () => {
    for (const lang of ["es", "sr", "el"] as const) {
      expect(decimalText(12.5, 1, lang)).toBe("12,5");
      expect(decimalText(-2.74, 1, lang)).toBe("−2,7");
      expect(decimalText(-0.04, 1, lang)).toBe("0,0");
      expect(decimalText(0.375, 2, lang)).toBe("0,38");
      expect(wholeText(-4, lang)).toBe("−4");
      expect(signedText(1.24, 1, lang)).toBe("+1,2");
    }
    expect(percentText(45, 0, "es")).toBe("45 %");
    expect(percentText(45, 0, "sr")).toBe("45%");
    expect(percentText(12.5, 1, "el")).toBe("12,5%");
  });

  it("shows a missing value as the same dash in every language", () => {
    expect(MISSING).toBe("–");
    for (const lang of LANGS) {
      expect(decimalText(null, 1, lang)).toBe("–");
      expect(decimalText(undefined, 1, lang)).toBe("–");
      expect(wholeText(null, lang)).toBe("–");
      expect(percentText(null, 0, lang)).toBe("–");
      expect(signedText(null, 1, lang)).toBe("–");
    }
    expect(oneDecimal(null)).toBe(MISSING);
    expect(roundLabel(null)).toBe(MISSING);
  });
});

describe("date formatting per language", () => {
  it("writes English dates exactly as the site does today", () => {
    expect(dayText(THU, "en", BERLIN)).toBe("Thu 10 Dec");
    expect(weekdayText(THU, "en", BERLIN)).toBe("Thu");
    expect(clockText(THU, "en", BERLIN)).toBe("20:30");
    expect(tipoffText(THU, "en", BERLIN)).toBe("Thu 20:30");
    expect(dateText(THU, "en", BERLIN)).toBe("10 Dec");
    expect(longDateText(THU, "en", BERLIN)).toBe("10 December 2026");
    expect(formatDay(THU, BERLIN)).toBe("Thu 10 Dec");
    expect(formatWeekday(THU, BERLIN)).toBe("Thu");
    expect(formatClock(THU, BERLIN)).toBe("20:30");
    expect(formatTipoff(THU, BERLIN)).toBe("Thu 20:30");
    expect(formatDate(THU, BERLIN)).toBe("10 Dec");
    expect(monthName(11, "en")).toBe("December");
    expect(monthName(11, "en", "short")).toBe("Dec");
    expect(weekdayName(4, "en")).toBe("Thursday");
    expect(weekdayName(4, "en", "short")).toBe("Thu");
  });

  it("writes Spanish (Spain) day and month names", () => {
    expect(dayText(THU, "es", BERLIN)).toBe("jue, 10 dic");
    expect(weekdayText(THU, "es", BERLIN)).toBe("jue");
    expect(clockText(THU, "es", BERLIN)).toBe("20:30");
    expect(longDateText(THU, "es", BERLIN)).toBe("10 de diciembre de 2026");
    expect(monthName(11, "es")).toBe("diciembre");
    expect(weekdayName(4, "es")).toBe("jueves");
  });

  it("writes Serbian day and month names in Latin letters only", () => {
    expect(dayText(THU, "sr", BERLIN)).toBe("čet 10. dec");
    expect(weekdayText(THU, "sr", BERLIN)).toBe("čet");
    expect(clockText(THU, "sr", BERLIN)).toBe("20:30");
    expect(monthName(11, "sr")).toBe("decembar");
    expect(weekdayName(4, "sr")).toBe("četvrtak");
    const all = [dayText(THU, "sr", BERLIN), longDateText(THU, "sr", BERLIN), timeAgoText(THU, Date.parse(THU) + 7_200_000, "sr")];
    for (let m = 0; m < 12; m++) all.push(monthName(m, "sr"), monthName(m, "sr", "short"));
    for (let d = 0; d < 7; d++) all.push(weekdayName(d, "sr"), weekdayName(d, "sr", "short"));
    for (const text of all) expect(text).not.toMatch(CYRILLIC);
  });

  it("writes Greek day and month names, with a 24-hour clock", () => {
    expect(dayText(THU, "el", BERLIN)).toBe("Πέμ 10 Δεκ");
    expect(clockText(THU, "el", BERLIN)).toBe("20:30");
    expect(tipoffText(THU, "el", BERLIN)).toMatch(/^Πέμ,? 20:30$/);
    expect(weekdayName(4, "el")).toBe("Πέμπτη");
    expect(monthName(11, "el")).toMatch(/^Δεκ/);
    expect(monthName(11, "el")).toMatch(GREEK);
  });

  it("says how long ago in each language, English as today", () => {
    const now = Date.parse(THU) + 2 * 3_600_000;
    expect(timeAgoText(THU, now, "en")).toBe("2 hours ago");
    expect(timeAgo(THU, now)).toBe("2 hours ago");
    expect(timeAgoText(THU, Date.parse(THU) + 60_000, "en")).toBe("1 minute ago");
    expect(timeAgoText(THU, Date.parse(THU) + 3 * 86_400_000, "en")).toBe("3 days ago");
    expect(timeAgoText(THU, now, "es")).toBe("hace 2 horas");
    expect(timeAgoText(THU, now, "sr")).toBe("pre 2 sata");
    expect(timeAgoText(THU, now, "el")).toMatch(GREEK);
  });
});

describe("terms that are never translated", () => {
  it("is the owner's list", () => {
    expect(NEVER_TRANSLATED).toEqual([
      "PIR",
      "PTS",
      "REB",
      "AST",
      "STL",
      "BLK",
      "TO",
      "MIN",
      "FG",
      "3P",
      "FT",
      "+/-",
      "G",
      "F",
      "C",
      "Euroleague",
      "Dunkest",
      "Euro Fantasy Hoops",
      "YouTube",
      "fantasy",
      "GP",
      "PF",
      "FD",
      "PPS",
      "Pos",
      "OReb",
      "DReb",
      "L3",
      "Starts L3",
    ]);
  });

  it("matches a term as the site writes it: EuroLeague for Euroleague, the true minus in +/−", () => {
    expect(keepsTerm("EuroLeague round 12", "Euroleague")).toBe(true);
    expect(keepsTerm("Euroleague Basketball", "Euroleague")).toBe(true);
    expect(keepsTerm("+/−", "+/-")).toBe(true);
    expect(keepsTerm("Liga ACB", "Euroleague")).toBe(false);
    expect(keepsTerm("TOP", "TO")).toBe(false);
    expect(keepsTerm("go to the line", "TO")).toBe(false);
    expect(keepsTerm("12 TO", "TO")).toBe(true);
  });

  it("keeps club codes and player, club and coach names exactly as the site data writes them", () => {
    const data = readSiteData();
    const terms = dataTerms(data);
    const club = data.clubs[0];
    const player = data.players[0];
    const coach = data.coaches.find((c) => c.name !== null)!;
    expect(terms).toEqual(expect.arrayContaining([club.code, club.fantasy_code, club.name, club.short_name, player.name, player.surname, coach.name]));
    expect(new Set(terms).size).toBe(terms.length);
  });
});
