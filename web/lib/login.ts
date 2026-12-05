// The /login/ page's rules: where a visitor lands, the address both sign-in ways come back to, and
// which line each answer from the sign-in service shows.
import { isAuthApiError, isAuthImplicitGrantRedirectError, isAuthPKCECodeVerifierMissingError } from "@supabase/supabase-js";

export const LINES = {
  sent: "Check your inbox. Open the link in this browser, or enter the code below.",
  badEmail: "Enter a valid email address.",
  badCode: "Enter the 6-digit code from the email.",
  wrongCode: "That code is wrong or has expired. Check the email or ask for a new one.",
  tooMany: "Too many tries. Wait a minute and try again.",
  notSent: "Could not send the link. Try again.",
  elsewhere:
    "This link only works in the browser where you asked for it. Enter the 6-digit code from the email instead, or ask for a new link here.",
  linkExpired: "That sign-in link has expired or was already used. Ask for a new one.",
  google: "Google sign-in did not finish. Try again.",
  other: "Sign-in did not finish. Try again.",
} as const;

const PROBE_HOST = "probe.invalid";

/**
 * The landing table: `next` when it is a path on this site, otherwise "/". The URL parser has the
 * last word on the host, because browsers drop tabs and line breaks, so "/\t/other.site" is
 * "//other.site" to them.
 */
export function landingPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  try {
    return new URL(next, `https://${PROBE_HOST}`).host === PROBE_HOST ? next : "/";
  } catch {
    return "/";
  }
}

/** /login/ on the site the visitor started from, carrying where he lands afterwards. */
export function returnAddress(origin: string, next: string | null | undefined): string {
  return `${origin}/login/?next=${encodeURIComponent(landingPath(next))}`;
}

export const isEmail = (value: string) => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(value.trim());

export const isCode = (value: string) => /^[0-9]{6}$/.test(value.trim());

const tooMany = (error: unknown) => isAuthApiError(error) && error.status === 429;

/** The line for a refused "Email me a sign-in link". */
export const sendErrorLine = (error: unknown) => (tooMany(error) ? LINES.tooMany : LINES.notSent);

/**
 * The line for a refused code. A request that got no answer, or a server fault, is not the
 * visitor's code being wrong.
 */
export function codeErrorLine(error: unknown): string {
  if (tooMany(error)) return LINES.tooMany;
  if (isAuthApiError(error) && error.status >= 400 && error.status < 500) return LINES.wrongCode;
  return LINES.other;
}

/**
 * The line for an error the sign-in service put in the returned address, as the client library
 * reports it. The service gives an expired or used email link the code otp_expired; an error from
 * Google is passed on with no code, which the library reports as "unspecified_code". A returned
 * one-time code whose own secret this browser lacks is a link opened elsewhere, even when the
 * browser kept a secret from another unfinished sign-in.
 */
export function returnedErrorLine(error: unknown, hadCode = false): string {
  if (hadCode && isAuthPKCECodeVerifierMissingError(error)) return LINES.elsewhere;
  if (!isAuthImplicitGrantRedirectError(error)) return LINES.other;
  const code = error.details?.code;
  if (code === "otp_expired") return LINES.linkExpired;
  if (code === "unspecified_code") return LINES.google;
  return LINES.other;
}

/**
 * Removes a returned one-time code from the address bar and the history entry, keeping `next`.
 * Returns whether there was one.
 */
export function dropReturnedCode(): boolean {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("code")) return false;
  url.searchParams.delete("code");
  url.searchParams.delete("sb_flow_id");
  window.history.replaceState(window.history.state, "", url.toString());
  return true;
}

/** Goes to `path` in place of /login/, so Back does not return to the sign-in page. */
export function leavePage(path: string): void {
  window.location.replace(path);
}
