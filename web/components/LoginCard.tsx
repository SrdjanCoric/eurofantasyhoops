"use client";

import { type FormEvent, type MouseEvent, useEffect, useState } from "react";
import {
  codeErrorLine,
  dropReturnedCode,
  isCode,
  isEmail,
  landingPath,
  leavePage,
  LINES,
  returnAddress,
  returnedErrorLine,
  sendErrorLine,
} from "@/lib/login";
import { mergeAfterSignIn } from "@/lib/follow-sync";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { getSupabase } from "@/lib/supabase";
import { BallIcon, GoogleIcon } from "./icons";

const nextParam = () => new URLSearchParams(window.location.search).get("next");
const hasParam = (name: string, value?: string) => {
  const params = new URLSearchParams(window.location.search);
  return value === undefined ? params.has(name) : params.get(name) === value;
};

export const DELETED_LINE = "Your account was deleted.";
const backHere = () => returnAddress(window.location.origin, nextParam());

/**
 * The /login/ card, as design/mockup/login.html draws it. The built HTML shows the email step; once
 * the page loads, the card reads the address the sign-in service sent the visitor back to.
 */
export default function LoginCard({ configured }: { configured: boolean }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ line: string; invalid: boolean } | null>(null);
  const [deleted, setDeleted] = useState(false);

  useEffect(() => setDeleted(hasParam("deleted", "1")), []);

  useEffect(() => {
    // Read before the client starts: it removes the one-time code from the address once used.
    const returned = hasParam("code");
    const client = getSupabase();
    if (client === null) return;
    let live = true;
    (async () => {
      const supabase = await client;
      // The library reads the returned address while it starts: it exchanges a one-time code only
      // when this browser kept the matching secret, and then removes the code itself.
      const { error } = await supabase.auth.initialize();
      const codeLeft = dropReturnedCode();
      if (!live) return;
      if (error) return setNotice(returnedErrorLine(error, codeLeft));
      const { data } = await supabase.auth.getSession();
      if (!live) return;
      if (data.session) {
        // A sign-in that completed here joins the browser's followed players to the account once;
        // a saved session that was only restored does not.
        if (returned) await mergeAfterSignIn();
        return leavePage(landingPath(nextParam()));
      }
      if (codeLeft) setNotice(LINES.elsewhere);
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  async function google() {
    try {
      const supabase = await getSupabase();
      const result = await supabase?.auth.signInWithOAuth({ provider: "google", options: { redirectTo: backHere() } });
      if (result?.error) setNotice(LINES.google);
    } catch {
      setNotice(LINES.google);
    }
  }

  async function sendLink(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!isEmail(email)) return setFieldError({ line: LINES.badEmail, invalid: true });
    setFieldError(null);
    setBusy(true);
    try {
      const supabase = await getSupabase()!;
      const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: backHere() } });
      if (error) return setFieldError({ line: sendErrorLine(error), invalid: false });
      setNotice(null);
      setStep("code");
    } catch {
      setFieldError({ line: LINES.notSent, invalid: false });
    } finally {
      setBusy(false);
    }
  }

  async function signInWithCode(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!isCode(code)) return setFieldError({ line: LINES.badCode, invalid: true });
    setFieldError(null);
    setBusy(true);
    try {
      const supabase = await getSupabase()!;
      const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
      if (error) return setFieldError({ line: codeErrorLine(error), invalid: false });
      await mergeAfterSignIn();
      leavePage(landingPath(nextParam()));
    } catch {
      setFieldError({ line: LINES.other, invalid: false });
    } finally {
      setBusy(false);
    }
  }

  function anotherEmail(event: MouseEvent) {
    event.preventDefault();
    setStep("email");
    setCode("");
    setFieldError(null);
  }

  const under = (id: string) =>
    fieldError && (
      <p className="ferr" id={`${id}-error`} role="alert">
        {fieldError.line}
      </p>
    );
  const fieldProps = (id: string) =>
    fieldError?.invalid ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : { "aria-describedby": fieldError ? `${id}-error` : undefined };

  return (
    <section className="card signin" aria-labelledby="signin-title">
      {deleted && (
        <p className="note" role="status">
          {DELETED_LINE}
        </p>
      )}
      <a className="brand" href="/">
        <span className="mark">
          <BallIcon />
        </span>
        <span>
          <b>Euro Fantasy Hoops</b>
          <span className="sub">EuroLeague dashboard</span>
        </span>
      </a>
      <div>
        <div className="eyebrow">Free account</div>
        <h1 className="h1" id="signin-title">
          Sign in to Euro Fantasy Hoops
        </h1>
      </div>
      <p className="lead">
        {SHOW_PREDICTIONS
          ? "Free account. No payment. Unlocks comparison, projections, price radar, round picks, shot maps and on/off numbers."
          : "Free account. No payment. Unlocks comparison, price radar, shot maps and on/off numbers."}
      </p>
      {notice && (
        <p className="alert" role="alert">
          {notice}
        </p>
      )}

      {!configured ? (
        <p className="unset">Sign-in is not set up on this build.</p>
      ) : (
        <>
          <button className="btn ghost wide" id="login-google" type="button" onClick={google}>
            <GoogleIcon /> Continue with Google
          </button>
          <div className="or">or</div>
          {step === "email" ? (
            <form id="login-form" noValidate onSubmit={sendLink}>
              <div>
                <label className="flabel" htmlFor="login-email">
                  Email
                </label>
                <input
                  className="field"
                  id="login-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  {...fieldProps("login-email")}
                />
                {under("login-email")}
              </div>
              <button className="btn wide" id="login-send" type="submit" disabled={busy}>
                Email me a sign-in link
              </button>
            </form>
          ) : (
            <form id="login-code-form" noValidate onSubmit={signInWithCode}>
              <p className="note" role="status">
                {LINES.sent}
              </p>
              <p className="codeline">Opened the email on another device? Enter the 6-digit code from it.</p>
              <div>
                <label className="flabel" htmlFor="login-code">
                  Code
                </label>
                <input
                  className="field"
                  id="login-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]*"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  {...fieldProps("login-code")}
                />
                {under("login-code")}
              </div>
              <button className="btn wide" id="login-verify" type="submit" disabled={busy}>
                Sign in with code
              </button>
              <a className="another" href="#login-email" onClick={anotherEmail}>
                Use another email
              </a>
            </form>
          )}
        </>
      )}

      <p className="fine">
        No password to remember. We keep your email and the players you follow, and nothing else. No ads and no newsletters. You can delete your
        account at any time. <a href="/privacy/">Privacy</a>
      </p>
    </section>
  );
}
