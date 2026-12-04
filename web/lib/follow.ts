// The players a visitor follows, kept in his own browser only. The key and its shape (a JSON list
// of league player codes) are a contract: the account page reads them too.

export const FOLLOW_KEY = "efh-follow";

/**
 * The stored codes, in the order they were followed. Anything that is not a list of codes, and a
 * browser that refuses storage, counts as nobody followed.
 */
export function readFollowed(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(FOLLOW_KEY) ?? "[]");
    return Array.isArray(value) && value.every((code) => typeof code === "string") ? value : [];
  } catch {
    return [];
  }
}

export function writeFollowed(codes: string[]) {
  try {
    window.localStorage.setItem(FOLLOW_KEY, JSON.stringify(codes));
  } catch {
    // No storage: the choice holds until the page is closed.
  }
}

/** `codes` with `code` added at the end, or taken out when it is there. */
export const toggleFollowed = (codes: string[], code: string) =>
  codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code];
