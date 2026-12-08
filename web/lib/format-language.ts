// The one place that turns numbers, percentages, dates, weekdays and month names into text for a
// language. English is written exactly as the site always wrote it; Spanish (Spain), Serbian (Latin
// script) and Greek follow their own local custom: a decimal comma, local day and month names and a
// 24-hour clock. A missing value is the same dash in every language. Imported by modules the build
// scripts run under Node, so it imports only Node-safe modules.
import { LOCALE, SITE_LANG, type Lang } from "./language.ts";
import { MINUS, numberText } from "./minus.ts";

export { LANGS, LOCALE, type Lang } from "./language.ts";

/** What every language shows for a value that is missing. */
export const MISSING = "–";

type Maybe = number | null | undefined;

/** Intl writes a hyphen-minus in some languages; the site writes the true minus sign. */
const trueMinus = (text: string) => text.replace(/^-/, MINUS);

function localNumber(value: number, digits: number, lang: Lang, style: "decimal" | "percent" = "decimal"): string {
  const format = new Intl.NumberFormat(LOCALE[lang], { style, minimumFractionDigits: digits, maximumFractionDigits: digits });
  const shown = format.format(style === "percent" ? value / 100 : value);
  // "−0,0" is never shown: a value that rounds to zero is written without a sign, as in English.
  const zero = format.format(0);
  return shown.replace(/^[-−]/, "") === zero ? zero : trueMinus(shown);
}

/** `value` with `digits` decimals ("12.5", "12,5"), a true minus sign, and no "−0.0"; MISSING when there is none. */
export function decimalText(value: Maybe, digits = 1, lang: Lang = SITE_LANG): string {
  if (value == null) return MISSING;
  return lang === "en" ? numberText(value, digits, "en") : localNumber(value, digits, lang);
}

/** A whole number with a true minus sign; MISSING when there is none. */
export const wholeText = (value: Maybe, lang: Lang = SITE_LANG) => decimalText(value, 0, lang);

/** Always signed: "+1.2", "−1.2", and "0.0" when it rounds to zero; MISSING when there is none. */
export function signedText(value: Maybe, digits = 1, lang: Lang = SITE_LANG): string {
  if (value == null) return MISSING;
  const shown = decimalText(value, digits, lang);
  return shown.startsWith(MINUS) || shown === decimalText(0, digits, lang) ? shown : `+${shown}`;
}

/**
 * "1st", "22nd" in English; "1.º" in Spanish (a place, "puesto", is masculine); "1η" in Greek (a
 * place, "θέση", is feminine); "1." elsewhere.
 */
export function ordinalText(n: number, lang: Lang = SITE_LANG): string {
  if (lang === "es") return `${n}.º`;
  if (lang === "el") return `${n}η`;
  if (lang !== "en") return `${n}.`;
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** A rank in a league table: as `ordinalText` ("3rd", "3.º"), but "#3" in Greek, as Greek writes a rank. */
export const rankText = (n: number, lang: Lang = SITE_LANG) => (lang === "el" ? `#${n}` : ordinalText(n, lang));

/**
 * A win share from 0 to 1 with three decimals: English writes it the American way (".714", "1.000",
 * ".000" with no games); other languages keep the leading zero and their decimal comma ("0,714",
 * "1,000").
 */
export function winShareText(share: number | null, lang: Lang = SITE_LANG): string {
  if (lang !== "en") return decimalText(share ?? 0, 3, lang);
  if (share === null) return ".000";
  return share >= 1 ? "1.000" : decimalText(share, 3, lang).replace(/^0/, "");
}

/** A whole number with the language's thousands separator: "12,500", "12.500". */
export const groupedText = (value: number, lang: Lang = SITE_LANG) => value.toLocaleString(LOCALE[lang]);

/** A percentage given as 0 to 100: "45%" in English, "45 %" in Spanish; MISSING when there is none. */
export function percentText(value: Maybe, digits = 0, lang: Lang = SITE_LANG): string {
  if (value == null) return MISSING;
  return lang === "en" ? `${numberText(value, digits, "en")}%` : localNumber(value, digits, lang, "percent");
}

/** The sign after a number that is already written as a percentage: "%" in English, "\u00a0%" (a no-break space first) in Spanish. */
export const percentSign = (lang: Lang = SITE_LANG) => (lang === "en" ? "%" : percentText(0, 0, lang).replace(/^0/, ""));

function parts(iso: string, lang: Lang, timeZone: string | undefined, options: Intl.DateTimeFormatOptions) {
  const list = new Intl.DateTimeFormat(LOCALE[lang], { ...options, timeZone }).formatToParts(new Date(iso));
  return (type: Intl.DateTimeFormatPartTypes) => list.find((p) => p.type === type)?.value ?? "";
}

/**
 * The whole date as the language's own pattern writes it. Serbian writes the year as an ordinal, with
 * its dot ("5. jan 2027."); the text lists drop that dot where another punctuation mark follows (see
 * lib/text.ts).
 */
const local = (iso: string, lang: Lang, timeZone: string | undefined, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(LOCALE[lang], { ...options, timeZone }).format(new Date(iso));

const CLOCK: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };

/** "Thu 4 Dec", "jue, 4 dic": short weekday, day and short month in `timeZone` (the runtime's own when not given). */
export function dayText(iso: string, lang: Lang = SITE_LANG, timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" };
  if (lang !== "en") return local(iso, lang, timeZone, options);
  const part = parts(iso, lang, timeZone, options);
  return `${part("weekday")} ${part("day")} ${part("month")}`;
}

/**
 * A season as the data labels it ("2026-27"): Serbian writes the two years with a slash ("2026/27");
 * English keeps the label as it is.
 */
export const seasonLabelText = (label: string, lang: Lang = SITE_LANG) => (lang === "en" ? label : label.replace(/^(\d{4})-(\d{2})$/, "$1/$2"));

/** "Thu", "jue": the short weekday in `timeZone`. */
export const weekdayText = (iso: string, lang: Lang = SITE_LANG, timeZone?: string) => parts(iso, lang, timeZone, { weekday: "short" })("weekday");

/** "20:30": the 24-hour time in `timeZone`, in every language. */
export function clockText(iso: string, lang: Lang = SITE_LANG, timeZone?: string): string {
  const part = parts(iso, lang, timeZone, CLOCK);
  return `${part("hour")}:${part("minute")}`;
}

/** "Thu 18:30": short weekday and 24-hour time in `timeZone`. */
export function tipoffText(iso: string, lang: Lang = SITE_LANG, timeZone?: string): string {
  if (lang !== "en") return local(iso, lang, timeZone, { weekday: "short", ...CLOCK });
  const part = parts(iso, lang, timeZone, { weekday: "short", ...CLOCK });
  return `${part("weekday")} ${part("hour")}:${part("minute")}`;
}

/** "Thu 3 Dec 2026, 18:30": short weekday, day, short month, year and 24-hour time in `timeZone`. */
export function fullTipoffText(iso: string, lang: Lang = SITE_LANG, timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", year: "numeric", ...CLOCK };
  if (lang !== "en") return local(iso, lang, timeZone, options);
  const part = parts(iso, lang, timeZone, options);
  return `${part("weekday")} ${part("day")} ${part("month")} ${part("year")}, ${part("hour")}:${part("minute")}`;
}

/** "16 Jan 2026": day, short month and year in `timeZone`. */
export function dateYearText(iso: string, lang: Lang = SITE_LANG, timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
  if (lang !== "en") return local(iso, lang, timeZone, options);
  const part = parts(iso, lang, timeZone, options);
  return `${part("day")} ${part("month")} ${part("year")}`;
}

/** "3 Dec 2026, 18:40": day, short month, year and 24-hour time in `timeZone`. */
export function dateYearClockText(iso: string, lang: Lang = SITE_LANG, timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric", ...CLOCK };
  if (lang !== "en") return local(iso, lang, timeZone, options);
  const part = parts(iso, lang, timeZone, options);
  return `${part("day")} ${part("month")} ${part("year")}, ${part("hour")}:${part("minute")}`;
}

/** "4 Dec": day and short month in `timeZone`. */
export function dateText(iso: string, lang: Lang = SITE_LANG, timeZone?: string): string {
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  if (lang !== "en") return local(iso, lang, timeZone, options);
  const part = parts(iso, lang, timeZone, options);
  return `${part("day")} ${part("month")}`;
}

/**
 * A calendar day ("2026-12-05"): "5 Dec", or "5 Dec 2027" `withYear`. English months are their first
 * three letters ("5 Sep"), as the injury notes always wrote them.
 */
export function calendarDayText(day: string, withYear: boolean, lang: Lang = SITE_LANG): string {
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) };
  const iso = `${day}T12:00:00Z`;
  if (lang !== "en") return local(iso, lang, "UTC", options);
  const month = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(iso));
  return `${Number(day.slice(8, 10))} ${month}${withYear ? ` ${day.slice(0, 4)}` : ""}`;
}

/** "5 de diciembre", "5 de diciembre de 2027": a day as a Spanish sentence names it, with "de" before the full month and the year. */
const spanishDay = (day: number, month: number, year: string | null) => `${day} de ${monthName(month, "es")}${year === null ? "" : ` de ${year}`}`;

/** "5 Δεκεμβρίου", "5 Δεκεμβρίου 2027": a day as a Greek sentence names it, the full month in the genitive. */
const greekDay = (day: number, month: number, year: string | null) => `${day} ${monthInSentence(month, "el")}${year === null ? "" : ` ${year}`}`;

/**
 * A calendar day ("2026-12-05") as a running sentence names it: Serbian writes the full month in the
 * genitive ("5. decembra", "5. decembra 2027"), Greek too ("5 Δεκεμβρίου", "5 Δεκεμβρίου 2027"),
 * Spanish the full month after "de" ("5 de diciembre", "5 de diciembre de 2027"); every other
 * language as `calendarDayText`.
 */
export function sentenceDayText(day: string, withYear: boolean, lang: Lang = SITE_LANG): string {
  if (lang === "es") return spanishDay(Number(day.slice(8, 10)), Number(day.slice(5, 7)) - 1, withYear ? day.slice(0, 4) : null);
  if (lang === "el") return greekDay(Number(day.slice(8, 10)), Number(day.slice(5, 7)) - 1, withYear ? day.slice(0, 4) : null);
  if (lang !== "sr") return calendarDayText(day, withYear, lang);
  const month = monthInSentence(Number(day.slice(5, 7)) - 1, lang);
  return `${Number(day.slice(8, 10))}. ${month}${withYear ? ` ${day.slice(0, 4)}.` : ""}`;
}

/**
 * "24 September 2026", "24 de septiembre de 2026": day, full month and year in `timeZone`, as a
 * sentence names a day; Serbian takes the genitive month ("24. septembra 2026").
 */
export function longDateText(iso: string, lang: Lang = SITE_LANG, timeZone?: string): string {
  if (lang !== "sr") return local(iso, lang, timeZone, { day: "numeric", month: "long", year: "numeric" });
  const part = parts(iso, lang, timeZone, { day: "numeric", month: "numeric", year: "numeric" });
  return `${Number(part("day"))}. ${monthInSentence(Number(part("month")) - 1, lang)} ${part("year")}.`;
}

/**
 * A day and time in `timeZone` as a sentence names them: Serbian "7. decembra u 12:23", with the year
 * "7. decembra 2026. u 12:23"; Spanish "7 de diciembre, 12:23", with the year "7 de diciembre de
 * 2026, 12:23"; Greek "7 Δεκεμβρίου στις 12:23", with the year "7 Δεκεμβρίου 2026 στις 12:23"; other
 * languages as their compact form ("Mon 7 Dec 12:23", with the year "7 Dec 2026, 12:23").
 */
export function sentenceMomentText(iso: string, withYear: boolean, lang: Lang = SITE_LANG, timeZone?: string): string {
  if (lang === "el") {
    const part = parts(iso, lang, timeZone, { day: "numeric", month: "numeric", year: "numeric" });
    return `${greekDay(Number(part("day")), Number(part("month")) - 1, withYear ? part("year") : null)} στις ${clockText(iso, lang, timeZone)}`;
  }
  if (lang === "es") {
    const part = parts(iso, lang, timeZone, { day: "numeric", month: "numeric", year: "numeric" });
    return `${spanishDay(Number(part("day")), Number(part("month")) - 1, withYear ? part("year") : null)}, ${clockText(iso, lang, timeZone)}`;
  }
  if (lang !== "sr") return withYear ? dateYearClockText(iso, lang, timeZone) : `${dayText(iso, lang, timeZone)} ${clockText(iso, lang, timeZone)}`;
  const part = parts(iso, lang, timeZone, { day: "numeric", month: "numeric", year: "numeric" });
  const day = `${Number(part("day"))}. ${monthInSentence(Number(part("month")) - 1, lang)}`;
  return `${withYear ? `${day} ${part("year")}.` : day} u ${clockText(iso, lang, timeZone)}`;
}

/**
 * Greek month names on their own, in the nominative. Intl's Greek gives the genitive even for a month
 * alone ("Δεκεμβρίου"), the form a date takes, so the month on its own is listed here.
 */
const GREEK_MONTHS = ["Ιανουάριος", "Φεβρουάριος", "Μάρτιος", "Απρίλιος", "Μάιος", "Ιούνιος", "Ιούλιος", "Αύγουστος", "Σεπτέμβριος", "Οκτώβριος", "Νοέμβριος", "Δεκέμβριος"];

/** A month's name, January as 0: "December", "diciembre", "Δεκέμβριος"; `short` gives "Dec", "dic", "Δεκ". */
export function monthName(month: number, lang: Lang = SITE_LANG, width: "long" | "short" = "long"): string {
  if (lang === "el" && width === "long") return GREEK_MONTHS[month];
  return new Intl.DateTimeFormat(LOCALE[lang], { month: width, timeZone: "UTC" }).format(Date.UTC(2026, month, 15));
}

/**
 * A month's name as a sentence uses it after a word such as "early" or "before", January as 0:
 * "December" in English; Serbian takes the genitive ("početkom decembra"), made from Intl's name
 * ("decembar" → "decembra", "mart" → "marta"); Greek takes the genitive ("αρχές Δεκεμβρίου"), the
 * month Intl writes in a date.
 */
export function monthInSentence(month: number, lang: Lang = SITE_LANG): string {
  if (lang === "el") return parts(new Date(Date.UTC(2026, month, 15)).toISOString(), lang, "UTC", { day: "numeric", month: "long" })("month");
  const name = monthName(month, lang);
  if (lang !== "sr") return name;
  return name.endsWith("bar") ? `${name.slice(0, -3)}bra` : `${name}a`;
}

/**
 * A whole month as the object of "before", January as 0: Greek takes the accusative with its article
 * ("πριν από τον Φεβρουάριο"), made from the nominative ("Φεβρουάριος" → "Φεβρουάριο"); every other
 * language as `monthInSentence`.
 */
export function monthAsObject(month: number, lang: Lang = SITE_LANG): string {
  return lang === "el" ? `τον ${monthName(month, lang).replace(/ς$/, "")}` : monthInSentence(month, lang);
}

/** A weekday's name, Sunday as 0: "Thursday", "jueves"; `short` gives "Thu", "jue". */
export function weekdayName(day: number, lang: Lang = SITE_LANG, width: "long" | "short" = "long"): string {
  // 4 January 2026 is a Sunday.
  return new Intl.DateTimeFormat(LOCALE[lang], { weekday: width, timeZone: "UTC" }).format(Date.UTC(2026, 0, 4 + day));
}

/** "2 hours ago", "hace 2 horas": at least a minute, then whole hours under a day, then whole days. */
export function timeAgoText(iso: string, now: number, lang: Lang = SITE_LANG): string {
  const minutes = Math.max(1, Math.floor((now - Date.parse(iso)) / 60_000));
  const say = new Intl.RelativeTimeFormat(lang === "en" ? "en" : LOCALE[lang], { numeric: "always" });
  if (minutes < 60) return say.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return say.format(-hours, "hour");
  return say.format(-Math.floor(hours / 24), "day");
}
