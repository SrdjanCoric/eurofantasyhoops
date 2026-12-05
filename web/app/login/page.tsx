import type { Metadata } from "next";
import LoginCard from "@/components/LoginCard";
import { LOGIN, pageMetadata } from "@/lib/page-meta";
import { supabaseSettings } from "@/lib/supabase";

export const metadata: Metadata = { ...pageMetadata(LOGIN), robots: { index: false } };

/** /login/: Google or an emailed link, no passwords. The bare header, as the mock-up draws it. */
export default function LoginRoute() {
  return (
    <main id="main" className="stack loginpage">
      <LoginCard configured={supabaseSettings() !== null} />
    </main>
  );
}
