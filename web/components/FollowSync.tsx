"use client";

import { useEffect } from "react";
import { syncFollowed } from "@/lib/follow-sync";

/**
 * Brings the browser's followed list in line with a signed-in visitor's account on every page
 * load, also on pages without stars. Draws nothing.
 */
export default function FollowSync() {
  useEffect(() => {
    void syncFollowed();
  }, []);
  return null;
}
