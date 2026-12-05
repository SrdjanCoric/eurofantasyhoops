"use client";

import { useState, type ReactNode } from "react";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "h2h", label: "Head to head" },
] as const;

type Tab = (typeof TABS)[number]["id"];

/**
 * The match page's full-width tab bar and its panels. Every panel is in the built page; the ones not
 * chosen are hidden. Overview is chosen when the page opens.
 */
export default function MatchTabs(panels: Record<Tab, ReactNode>) {
  const [tab, setTab] = useState<Tab>("overview");
  return (
    <>
      <div className="seg wide" role="group" aria-label="Match sections">
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} aria-controls={`tab-${t.id}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {TABS.map((t) => (
        <div key={t.id} className="stack" id={`tab-${t.id}`} hidden={tab !== t.id}>
          {panels[t.id]}
        </div>
      ))}
    </>
  );
}
