import type { Metadata } from "next";
import { pageMetadata, PRIVACY } from "@/lib/page-meta";

export const metadata: Metadata = pageMetadata(PRIVACY);

const CONTACT = "privacy@eurofantasyhoops.com";

/**
 * /privacy/: what the site stores and who processes it, for the sign-in, account and email-sender
 * behaviour as planned. A change to what is stored or who processes it updates this page and its
 * "Last changed" date, which is written by hand so a rebuild does not make the policy look new.
 */
export default function PrivacyRoute() {
  return (
    <main id="main" className="stack textpage">
      <div className="pagehead">
        <div className="eyebrow">Site</div>
        <h1 className="h1">Privacy</h1>
        <p className="small muted">
          Last changed <time dateTime="2026-12-05">5 December 2026</time>
        </p>
      </div>

      <section className="card">
        <h2 className="h2">Short version</h2>
        <p>No ads, no newsletters, no tracking and no analytics.</p>
        <p>You can read every public page without an account. An account only unlocks some tools.</p>
      </section>

      <section className="card">
        <h2 className="h2">What an account stores</h2>
        <p>
          Your email address, the date the account was made, your plan (everyone is on the free plan) and the players you
          follow.
        </p>
        <p>
          If you sign in with Google, our sign-in service also keeps what Google sends it: your email, your name, a link to
          your profile picture and your Google account id. The site shows none of these except your email.
        </p>
        <p>Nothing else. There is no password: you sign in with a link sent to your email, or with Google.</p>
      </section>

      <section className="card">
        <h2 className="h2">What stays in your browser</h2>
        <p>
          Some things are kept in your browser&apos;s local storage, on your device, and are never sent to us: your light or
          dark choice, which sections you opened or closed on a phone, and the players you follow while you are not signed
          in.
        </p>
        <p>When you sign in, our sign-in service keeps your sign-in session there too, so you stay signed in.</p>
        <p>The site sets no cookies of its own.</p>
      </section>

      <section className="card">
        <h2 className="h2">Who else is involved</h2>
        <p>
          <b>Supabase</b> runs our sign-in service and the database that holds accounts, in the EU.
        </p>
        <p>
          <b>Cloudflare</b> hosts the site and runs the check that serves locked numbers. Like any web host, it sees your IP
          address and the pages you ask for.
        </p>
        <p>
          <b>Google</b> is involved only if you choose to sign in with Google.
        </p>
        <p>
          An <b>email-sending service</b> delivers your sign-in links, so it sees your email address.
        </p>
        <p>Each of them handles your data only to provide that service.</p>
      </section>

      <section className="card">
        <h2 className="h2">How long we keep it</h2>
        <p>We keep your account until you delete it. Cloudflare keeps its hosting logs under its own policy.</p>
      </section>

      <section className="card">
        <h2 className="h2">Deleting your account</h2>
        <p>
          On the <a href="/account/">Your account</a> page, press &ldquo;Delete account&rdquo;. That removes your email, your
          followed players and your settings for good.
        </p>
        <p>Or write to the address below and we delete it for you.</p>
        <p>To remove what is kept on your device, clear your browser&apos;s site data for this site.</p>
      </section>

      <section className="card">
        <h2 className="h2">Contact</h2>
        <p>
          Questions about your data, or a request to delete your account: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
        </p>
      </section>
    </main>
  );
}
