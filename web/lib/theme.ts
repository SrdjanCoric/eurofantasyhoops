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

/** The page's current mode: light when the page says so, otherwise the default dark. */
export const currentMode = (root: HTMLElement = document.documentElement): Mode =>
  root.getAttribute("data-mode") === "light" ? "light" : "dark";

/** Sets the mode the header's button switches, on this page and for the next ones. */
export function setMode(mode: Mode, root: HTMLElement = document.documentElement) {
  root.setAttribute("data-mode", mode);
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // No storage: the choice still applies to this page.
  }
}

/** Forgets the remembered mode, so the next page opens in the default. */
export function forgetMode() {
  try {
    localStorage.removeItem(MODE_KEY);
  } catch {
    // No storage: nothing was kept.
  }
}
