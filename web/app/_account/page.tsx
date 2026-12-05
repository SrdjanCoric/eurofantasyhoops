import type { Metadata } from "next";
import AccountView from "@/components/AccountView";
import { followPlayers } from "@/lib/account-page";
import { imageSrc } from "@/lib/images";
import { ACCOUNT, pageMetadata } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";

export const metadata: Metadata = { ...pageMetadata(ACCOUNT), robots: { index: false } };

/**
 * /account/: the signed-in visitor's sign-in details, followed players, theme, signing out and
 * deleting the account. The built page holds no visitor's details: only the page head and a card
 * asking to sign in; the rest is read in the browser with his own session.
 */
export default function AccountRoute() {
  const players = followPlayers(readSiteData(), (file) => imageSrc(file));
  return (
    <main id="main" className="stack accountpage">
      <div className="pagehead">
        <div className="eyebrow">Account</div>
        <h1 className="h1">Your account</h1>
        <p className="small muted">Your sign-in details, the players you follow and how the site looks.</p>
      </div>
      <AccountView players={players} />
    </main>
  );
}
