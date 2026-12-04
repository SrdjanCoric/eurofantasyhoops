"use client";

import { toggleMode } from "@/lib/theme";
import { SunIcon } from "./icons";

export default function ModeToggle() {
  return (
    <button
      type="button"
      className="iconbtn"
      id="mode-toggle"
      aria-label="Switch between light and dark"
      onClick={() => toggleMode()}
    >
      <SunIcon />
    </button>
  );
}
