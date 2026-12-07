"use client";

import { toggleMode } from "@/lib/theme";
import { t } from "@/lib/text";
import { SunIcon } from "./icons";

export default function ModeToggle() {
  return (
    <button
      type="button"
      className="iconbtn"
      id="mode-toggle"
      aria-label={t("header.modeToggle")}
      onClick={() => toggleMode()}
    >
      <SunIcon />
    </button>
  );
}
