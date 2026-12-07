/** The text of the shared hint on `el` or inside it (components/Hint.tsx), or null when it has none. */
export function hintText(el: Element): string | null {
  const label = el.matches(".hint") ? el : el.querySelector(".hint");
  return label?.getAttribute("data-hint") ?? null;
}
