"use client";

import { useState, type ReactNode } from "react";
import { t } from "@/lib/text";

const TABS = [
  { id: "overview", label: t("club.tab.overview") },
  { id: "h2h", label: t("match.tab.h2h") },
  { id: "compare", label: t("match.tab.compare") },
  { id: "fantasy", label: t("compare.group.fantasy") },
] as const;

type Tab = (typeof TABS)[number]["id"];

/**
 * The match page's full-width tab bar and its panels. Every panel is in the built page; the ones not
 * chosen are hidden. Overview is chosen when the page opens. A tab with no panel (Fantasy after the
 * game) has no button either.
 */
export default function MatchTabs(panels: Record<Exclude<Tab, "fantasy">, ReactNode> & { fantasy?: ReactNode }) {
  const [tab, setTab] = useState<Tab>("overview");
  const shown = TABS.filter((t) => panels[t.id] !== undefined);
  return (
    <>
      <div className="seg wide" role="group" aria-label={t("match.sections")}>
        {shown.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} aria-controls={`tab-${t.id}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {shown.map((t) => (
        <div key={t.id} className="stack" id={`tab-${t.id}`} hidden={tab !== t.id}>
          {panels[t.id]}
        </div>
      ))}
    </>
  );
}
