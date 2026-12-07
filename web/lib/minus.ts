// Every number the site writes with a sign uses the true minus sign "−" (U+2212), never the
// hyphen "-" that `toFixed` and `String` give. Numbers follow the build's language: "−2.7" in
// English, "−2,7" in Serbian.
import { LOCALE, SITE_LANG, type Lang } from "./language.ts";

/** The true minus sign. */
export const MINUS = "−";

/**
 * `value` to `digits` decimals with a true minus sign: "−2.7"; "0.0", not "−0.0", when it rounds to
 * zero. English writes no thousands separator ("1234.5"); other languages write their own ("1.234,5").
 */
export function numberText(value: number, digits = 1, lang: Lang = SITE_LANG): string {
  const rounded = Math.abs(value).toFixed(digits);
  const shown =
    lang === "en"
      ? rounded
      : new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number(rounded));
  return value < 0 && Number(rounded) !== 0 ? `${MINUS}${shown}` : shown;
}

/** A number the data gives already rounded, with as many decimals as it has, in the build's language: "50.4", "50,4". */
export const givenNumber = (value: number, lang: Lang = SITE_LANG) => numberText(value, (String(value).split(".")[1] ?? "").length, lang);

/** A whole number with a true minus sign: "−4". */
export const whole = (value: number) => numberText(value, 0);

/** The number a shown text stands for, reading the true minus sign and the language's separators: "−1.5" and "−1,5" are -1.5. */
export function shownValue(text: string, lang: Lang = SITE_LANG): number {
  const plain = text.replace(MINUS, "-");
  return Number(lang === "en" ? plain : plain.replace(/\./g, "").replace(",", "."));
}
