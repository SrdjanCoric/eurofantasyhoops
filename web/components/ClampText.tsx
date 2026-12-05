"use client";

import { useState } from "react";

/**
 * Intro text cut to two lines at 720px and narrower (`.clamp-ph` in the stylesheet), with a
 * "More" button after it that opens and shuts it. Above 720px the text is whole and the button
 * hidden, as the mock-up's site.js does it.
 */
export default function ClampText({ className, children }: { className?: string; children: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className={[className, "clamp-ph", open && "open"].filter(Boolean).join(" ")}>{children}</p>
      <button type="button" className="clampbtn only-phone" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Less" : "More"}
      </button>
    </>
  );
}
