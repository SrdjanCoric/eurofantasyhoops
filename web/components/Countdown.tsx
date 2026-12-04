"use client";

import { useEffect, useState } from "react";
import { countdownParts } from "@/lib/fixtures";

/**
 * Time left until `target` (UTC), ticking every second from the visitor's own clock. A static page
 * cannot know that clock, so the built page shows --:--:-- until the script runs.
 */
export default function Countdown({ target }: { target: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (now === null) return <span className="v">--:--:--</span>;
  const { hm, s } = countdownParts(Date.parse(target) - now);
  return (
    <span className="v">
      {hm}
      <small>{s}</small>
    </span>
  );
}
