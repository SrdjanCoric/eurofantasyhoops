import type { Metadata } from "next";
import { NOT_FOUND_METADATA } from "@/lib/page-meta";

export const metadata: Metadata = NOT_FOUND_METADATA;

const LINKS = [
  ["Dashboard", "/"],
  ["Round preview", "/round-preview/"],
  ["Injury report", "/injuries/"],
];

/** Any unknown address: written to 404.html at the top of the build, which the host serves with a 404 status. */
export default function NotFound() {
  return (
    <main id="main" className="stack">
      <section className="card">
        <h1 className="h1">Page not found</h1>
        <p>That page does not exist, or it has moved.</p>
        <p>
          {LINKS.map(([label, href], i) => (
            <span key={href}>
              {i > 0 && " · "}
              <a href={href}>{label}</a>
            </span>
          ))}
        </p>
      </section>
    </main>
  );
}
