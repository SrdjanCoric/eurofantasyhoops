import type { Metadata } from "next";
import { pageMetadata, PRIVACY } from "@/lib/page-meta";

export const metadata: Metadata = pageMetadata(PRIVACY);

const CONTACT = "privacy@eurofantasyhoops.com";

/**
 * /privacy/: what the site keeps and who else is involved, for the site as it runs with accounts
 * switched off: no sign-in, nothing collected, three choices kept in the visitor's own browser. A
 * change to what is kept or who is involved updates this page and its "Last changed" date, which is
 * written by hand so a rebuild does not make the policy look new.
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
        <p>There are no accounts and no sign-in. We do not collect your email address or anything else about you.</p>
        <p>Every page and every number is open to everyone.</p>
      </section>

      <section className="card">
        <h2 className="h2">What stays in your browser</h2>
        <p>
          Three things are kept in your browser&apos;s local storage, on your device, and are never sent to us: your light or
          dark choice, the players you follow, and which sections you opened or closed on a phone.
        </p>
        <p>The site sets no cookies of its own.</p>
      </section>

      <section className="card">
        <h2 className="h2">Who else is involved</h2>
        <p>
          <b>Cloudflare</b> hosts the site. Like any web host, it sees your IP address and the pages you ask for, and handles
          them only to serve the site.
        </p>
      </section>

      <section className="card">
        <h2 className="h2">How long we keep it</h2>
        <p>We keep nothing about you. Cloudflare keeps its hosting logs under its own policy.</p>
        <p>What is kept in your browser stays there until you clear it.</p>
      </section>

      <section className="card">
        <h2 className="h2">Removing what is kept</h2>
        <p>Press a filled star again to stop following that player.</p>
        <p>To remove everything kept on your device, clear your browser&apos;s site data for this site.</p>
      </section>

      <section className="card">
        <h2 className="h2">Contact</h2>
        <p>
          Questions about privacy: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
        </p>
      </section>
    </main>
  );
}
