export const MODE_KEY = "efh-mode";
export type Mode = "light" | "dark";

/**
 * Runs inline in <head> before the body is drawn, so a remembered light choice shows from the
 * first moment. With no choice (or no storage) the page stays dark, the default in tokens.css.
 */
export const MODE_INIT_SCRIPT = `try{var m=localStorage.getItem(${JSON.stringify(MODE_KEY)});if(m==="light"||m==="dark")document.documentElement.setAttribute("data-mode",m)}catch(e){}`;

export function toggleMode(root: HTMLElement = document.documentElement): Mode {
  const next: Mode = root.getAttribute("data-mode") === "light" ? "dark" : "light";
  root.setAttribute("data-mode", next);
  try {
    localStorage.setItem(MODE_KEY, next);
  } catch {
    // No storage: the switch still applies to this page.
  }
  return next;
}
