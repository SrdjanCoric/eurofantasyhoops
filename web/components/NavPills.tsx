"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { SHOW_PREDICTIONS } from "@/lib/predictions";

/** The pills; Projections only while predictions are shown. */
const NAV = [
  { label: "Dashboard", href: "/" },
  { label: "Players", href: "/#all-players" },
  { label: "Round preview", href: "/round-preview/" },
  { label: "Injuries", href: "/injuries/" },
  { label: "Compare", href: "/compare/" },
  { label: "Projections", href: "/projections/" },
  { label: "Price radar", href: "/prices/" },
].filter((pill) => SHOW_PREDICTIONS || pill.href !== "/projections/");

/** The preview round's page (/round/<n>/) shows the same preview as /round-preview/, so it marks that pill; a past round's page marks none; a player page marks Players. */
const isCurrent = (href: string, pathname: string, previewRound: number | null) =>
  href === pathname ||
  (href === "/round-preview/" && previewRound !== null && pathname === `/round/${previewRound}/`) ||
  (href === "/#all-players" && pathname.startsWith("/player/"));

/** On a phone the row scrolls sideways; centre the current pill when it starts out of view. */
function reveal(row: HTMLElement) {
  const pill = row.querySelector<HTMLElement>('[aria-current="page"]');
  if (!pill || row.scrollWidth <= row.clientWidth) return;
  const p = pill.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  if (p.left < r.left + 24 || p.right > r.right - 24) {
    row.scrollLeft += p.left - r.left - (r.width - p.width) / 2;
  }
}

/** Marks which side of the row still hides pills, so the stylesheet can fade that edge. */
function markEdges(row: HTMLElement) {
  const max = row.scrollWidth - row.clientWidth;
  row.classList.toggle("more-l", max > 4 && row.scrollLeft > 4);
  row.classList.toggle("more-r", max > 4 && row.scrollLeft < max - 4);
}

export default function NavPills({ previewRound = null }: { previewRound?: number | null }) {
  const pathname = usePathname();
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    if (row.current) reveal(row.current);
  }, [pathname]);

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const update = () => markEdges(el);
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <nav className="navpills" aria-label="Main" ref={row}>
      {NAV.map(({ label, href }) => (
        // A #part never equals a pathname, so Players is current only on a player page.
        <a key={href} href={href} aria-current={isCurrent(href, pathname, previewRound) ? "page" : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}
