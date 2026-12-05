"use client";

import { useState, type ReactNode } from "react";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "standings", label: "Standings" },
  { id: "ratings", label: "Ratings" },
] as const;

type Tab = (typeof TABS)[number]["id"];

/**
 * The club page's tab bar and its three panels. Every panel is in the built page; the ones not
 * chosen are hidden. Overview is chosen when the page opens.
 */
export default function ClubTabs({ overview, standings, ratings }: Record<Tab, ReactNode>) {
  const [tab, setTab] = useState<Tab>("overview");
  const panels: Record<Tab, ReactNode> = { overview, standings, ratings };
  return (
    <>
      <div className="rowbar">
        <div className="seg" role="group" aria-label="Club sections">
          {TABS.map((t) => (
            <button key={t.id} type="button" aria-pressed={tab === t.id} aria-controls={`tab-${t.id}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {TABS.map((t) => (
        <div key={t.id} className="stack" id={`tab-${t.id}`} hidden={tab !== t.id}>
          {panels[t.id]}
        </div>
      ))}
    </>
  );
}
