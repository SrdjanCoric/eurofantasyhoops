// Every number the site writes with a sign uses the true minus sign "−" (U+2212), never the
// hyphen "-" that `toFixed` and `String` give.

/** The true minus sign. */
export const MINUS = "−";

/** `value` to `digits` decimals with a true minus sign: "−2.7"; "0.0", not "−0.0", when it rounds to zero. */
export function numberText(value: number, digits = 1): string {
  const shown = Math.abs(value).toFixed(digits);
  return value < 0 && Number(shown) !== 0 ? `${MINUS}${shown}` : shown;
}

/** A whole number with a true minus sign: "−4". */
export const whole = (value: number) => numberText(value, 0);

/** The number a shown text stands for, reading the true minus sign: "−1.5" is -1.5. */
export const shownValue = (text: string) => Number(text.replace(MINUS, "-"));
