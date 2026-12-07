"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { FoldRegistry, usePhone, type PageKind } from "@/lib/fold";
import { t } from "@/lib/text";

type FoldContext = { kind: PageKind; registry: FoldRegistry };

const Ctx = createContext<FoldContext | null>(null);

export function useFoldPage(): FoldContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("A collapsible section must sit inside a FoldPage that names the page kind.");
  return ctx;
}

const serverLabel = () => null;

function FoldAll({ registry, beside }: { registry: FoldRegistry; beside: boolean }) {
  const phone = usePhone();
  const label = useSyncExternalStore(registry.subscribe, registry.label, serverLabel);
  if (!phone || !label) return null;
  return (
    <div className={beside ? "foldall beside" : "foldall"}>
      <button type="button" className="foldall-btn" onClick={() => registry.setAll(label === "Expand all")}>
        {t(label === "Expand all" ? "fold.expandAll" : "fold.collapseAll")}
      </button>
    </div>
  );
}

/**
 * On a phone the browser jumps to a link's #target before the cards fold shut, so the page gets
 * shorter under it and the target ends up far below the screen. Once the folds are in place (and
 * the card holding the target has opened), this scrolls to the target again. Only once per page
 * load, and only when the address has a #target.
 */
function useHashAfterFolds() {
  const phone = usePhone();
  const done = useRef(false);
  useEffect(() => {
    if (!phone || done.current || location.hash.length < 2) return;
    let id: string;
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return;
    }
    const frame = requestAnimationFrame(() => {
      done.current = true;
      document.getElementById(id)?.scrollIntoView();
    });
    return () => cancelAnimationFrame(frame);
  }, [phone]);
}

/**
 * A page's main element. It names the page kind that keys every stored fold choice on the page,
 * and with `foldAll` adds the phone-only "Expand all / Collapse all" button at the top, or beside
 * `backlink` when the page starts with one.
 */
export default function FoldPage({
  kind,
  foldAll = false,
  backlink,
  className,
  children,
}: {
  kind: PageKind;
  foldAll?: boolean;
  backlink?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const [registry] = useState(() => new FoldRegistry());
  const value = useMemo(() => ({ kind, registry }), [kind, registry]);
  useHashAfterFolds();
  return (
    <Ctx.Provider value={value}>
      <main id="main" className={className} data-fold-all={foldAll ? "" : undefined}>
        {backlink}
        {foldAll && <FoldAll registry={registry} beside={backlink != null} />}
        {children}
      </main>
    </Ctx.Provider>
  );
}
